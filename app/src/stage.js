import { reactive } from "vue";
import initPlayer, { Player } from "./player/manim.js";
import { packetAt, seekPlan } from "./timeline.js";

// Playback of a run on the canvas, and interactive mode.
//
// A run is split into independently decodable packet chunks (a checkpoint every
// `checkpointEvery` packets). The timeline speaks in scene seconds, not packets,
// including frozen waits and gaps: `spans` maps logical frames to packets.

export const SIZE = { width: 1280, height: 720, frameRate: 30 };

export async function createStage(canvas, python, { onError }) {
  await initPlayer();
  let player = await Player.create(canvas);

  const state = reactive({
    timeline: { duration: 0, frame_rate: SIZE.frameRate, entries: [] },
    position: 0,
    playing: false,
    loop: true,
    live: false,
    building: false,
    progress: null, // of the build: { seconds, play, animations } (python.js)
    exporting: false,
    stalled: false, // interactive mode waits too long for Python (an endless handler?)
    canSeek: false,
    info: "", // for the status line; `details` are for developers
    details: "",
  });

  // clear() switches documents without restarting Python. A pending build or
  // interactive session still belongs to the document that requested it.
  let generation = 0;
  let packets = [], spans = [], checkpointEvery = 60;
  let shown = -1, startedAt = 0, wanted = null, consumedPacket = false;
  let scene = "", summary = "";
  let size = "";

  // Every use of the player goes through this queue: freeing it while a frame
  // draws would hand Rust a freed object.
  let queue = Promise.resolve();
  const exclusive = (task) => (queue = queue.then(task, task));

  async function resetPlayer() {
    if (typeof player.reset_stream === "function") {
      player.reset_stream();
    } else if (consumedPacket) {
      player.free();
      player = await Player.create(canvas);
    }
    shown = -1;
    consumedPacket = false;
  }

  async function showFrame(index) {
    if (index < 0 || index === shown) return;
    const { reset, first } = seekPlan(shown, index, checkpointEvery);
    if (reset) await resetPlayer();
    try {
      consumedPacket = true;
      for (let i = first; i < index; i++) player.advance(packets[i]);
      player.render(packets[index]);
      shown = index;
    } catch (error) {
      // The failed frame may already have changed the decoder.
      shown = -1;
      throw error;
    }
  }

  function setPosition(seconds) {
    state.position = Math.min(state.timeline.duration, Math.max(0, seconds));
  }

  function setPlaying(value) {
    state.playing = value;
    if (value) startedAt = performance.now() - state.position * 1000;
  }

  function fail(error) {
    setPlaying(false);
    onError(error?.name === "Stopped" ? "Stopped" : String(error));
  }

  function seek(seconds) {
    setPlaying(false);
    setPosition(seconds);
    wanted = state.position; // dragging only needs the latest position
  }

  function stepFrame(direction) {
    const { frame_rate: fps, duration } = state.timeline;
    const last = Math.max(0, Math.ceil(duration * fps - 1e-8) - 1);
    // Step from the logical frame the track shows, including frozen waits.
    const frame = Math.min(last, Math.floor(state.position * fps + 1e-8));
    seek(Math.min(last, Math.max(0, frame + direction)) / fps);
  }

  function togglePlay() {
    if (!state.playing && state.position >= state.timeline.duration) setPosition(0);
    setPlaying(!state.playing);
  }

  const updateSeek = () => { state.canSeek = !state.building && !state.live && spans.length > 0; };

  // -- interactive mode ---------------------------------------------------------
  // The last run's scene keeps running: every animation frame, the canvas's
  // input goes to Python, which draws one packet.
  // Python runs in a worker: a step is a round trip, at most one at a time.
  let live = false, liveEvents = [], liveLast = 0, liveTimes = [], stepping = false;
  let liveStarting = false;

  function point(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * canvas.width / r.width,
             y: (e.clientY - r.top) * canvas.height / r.height,
             scale: canvas.width / r.width };
  }
  const listeners = {
    pointerdown(e) {
      canvas.setPointerCapture(e.pointerId);
      canvas.focus({ preventScroll: true });
      const p = point(e);
      liveEvents.push({ type: "down", x: p.x, y: p.y, button: e.button });
    },
    pointerup(e) {
      const p = point(e);
      liveEvents.push({ type: "up", x: p.x, y: p.y, button: e.button });
    },
    pointermove(e) {
      const p = point(e);
      liveEvents.push({ type: e.buttons ? "drag" : "move", x: p.x, y: p.y,
                        dx: e.movementX * p.scale, dy: e.movementY * p.scale });
    },
    wheel(e) {
      e.preventDefault();
      const p = point(e);
      liveEvents.push({ type: "wheel", x: p.x, y: p.y, dy: e.deltaY });
    },
    contextmenu(e) { e.preventDefault(); },
    keydown(e) { if (!e.repeat) { e.preventDefault(); liveEvents.push({ type: "keydown", key: e.key }); } },
    keyup(e) { if (!e.repeat) { e.preventDefault(); liveEvents.push({ type: "keyup", key: e.key }); } },
  };
  for (const [kind, listener] of Object.entries(listeners)) {
    canvas.addEventListener(kind, (e) => { if (live) listener(e); }, { passive: kind !== "wheel" });
  }
  canvas.tabIndex = 0;

  async function startLive() {
    if (live || liveStarting || state.building) return;
    const current = generation;
    liveStarting = true;
    wanted = null;
    setPlaying(false);
    state.canSeek = false;
    try {
      await python.startLive();
      await exclusive(resetPlayer);
      if (current !== generation) return;
      live = true;
      state.live = true;
      liveEvents = []; liveLast = performance.now(); liveTimes = [];
      canvas.focus({ preventScroll: true });
    } catch (error) {
      if (current === generation) fail(error);
      state.live = false;
    } finally {
      liveStarting = false;
      if (!live) { updateSeek(); wanted = state.position; }
    }
  }

  /** Leaves interactive mode. `tellPython: false` when the worker is gone anyway. */
  function stopLive({ tellPython = true } = {}) {
    if (live && tellPython) python.stopLive().catch(() => {});
    live = false;
    state.live = false;
    state.stalled = false;
    updateSeek();
    wanted = state.position;
    shown = -1; // the live player belongs to a different stream
  }

  // A step that takes this long is probably stuck: the page offers Stop.
  const STALLED_MS = 1500;

  async function liveStep(now) {
    const current = generation;
    stepping = true;
    const stall = setTimeout(() => { if (live) state.stalled = true; }, STALLED_MS);
    const dt = Math.min((now - liveLast) / 1000, 0.1);
    liveLast = now;
    const events = liveEvents;
    liveEvents = [];
    try {
      const step = await python.step(dt, events);
      if (!live || current !== generation) return;
      if (step.error) {
        fail(step.error);
        stopLive();
      } else if (step.frame) {
        await exclusive(() => { consumedPacket = true; player.render(step.frame); });
        liveTimes.push(step.ms);
        if (liveTimes.length > 30) liveTimes.shift();
        const avg = liveTimes.reduce((a, b) => a + b, 0) / liveTimes.length;
        state.info = `${scene} · interactive`;
        state.details = `Python ${avg.toFixed(1)} ms/frame · ${step.frame.length.toLocaleString()} B/frame`;
      }
    } catch (error) {
      if (live && current === generation) { fail(error); stopLive(); }
    } finally {
      clearTimeout(stall);
      state.stalled = false;
      stepping = false;
    }
  }

  // -- the frame loop -----------------------------------------------------------
  const describe = () => {
    state.info = `${scene}${summary}`;
    state.details = `packet ${shown + 1}/${packets.length} · ${size} of packets`;
  };
  let closed = false;
  async function tick(now) {
    if (closed) return;
    if (live) {
      if (!stepping) liveStep(now);
    } else if (!state.building && !liveStarting && spans.length && (state.playing || wanted !== null)) {
      const current = generation;
      let time = wanted;
      wanted = null;
      if (time === null) {
        time = Math.max(0, (now - startedAt) / 1000);
        const { duration } = state.timeline;
        if (time >= duration) {
          if (state.loop && duration > 0) {
            time %= duration;
            startedAt = now - time * 1000;
          } else {
            time = duration;
            setPlaying(false);
          }
        }
      }
      const index = packetAt(spans, Math.floor(time * state.timeline.frame_rate + 1e-8));
      try {
        await exclusive(() => showFrame(index));
        if (current === generation && wanted === null && !state.building && !live) {
          setPosition(time);
          describe();
        }
      } catch (error) { if (current === generation) fail(error); }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  /** Runs `code`, then plays it (or starts interactive mode). Returns the scene name, or null. */
  /** `play: false` stops at the end, where there is something to see. */
  async function run(code, { sceneName, interactive = false, resume = false, play: wantsPlay = true, applicable = () => true } = {}) {
    if (state.building || liveStarting) return null;
    const current = generation;
    const keepTime = resume && !interactive && !live && spans.length > 0;
    const play = keepTime ? state.playing : wantsPlay;
    const position = keepTime ? state.position : wantsPlay ? 0 : Infinity;
    state.building = true;
    if (live) stopLive();
    wanted = null;
    setPlaying(false);
    state.canSeek = false;
    const collected = [];
    const started = performance.now();
    try {
      const checkpoint = typeof player.reset_stream === "function" ? 60 : 0;
      const result = await python.run(code, { ...SIZE, sceneName, checkpointEvery: checkpoint },
                                      (bytes) => { if (bytes) collected.push(bytes); else { collected.length = 0; state.progress = null; } },
                                      (progress) => { state.progress = progress; });
      if (current !== generation || !applicable()) return null;
      if (result.error) {
        fail(result.error);
        return null;
      }
      const seconds = ((performance.now() - started) / 1000).toFixed(2);
      scene = result.scene;
      summary = ` · rendered in ${seconds} s`;
      size = `${(result.bytes / 1024).toFixed(0)} kB`;
      await exclusive(() => {
        packets = collected;
        spans = result.spans;
        checkpointEvery = result.checkpoint_every;
        shown = -1;
      });
      if (current !== generation) return null;
      state.timeline = result.timeline;
      setPosition(position); // clamps to a shorter rerender
      if (!spans.length) {
        state.info = `${scene} · nothing to play${summary}`;
        return scene;
      }
      const frame = Math.floor(state.position * state.timeline.frame_rate + 1e-8);
      await exclusive(() => showFrame(packetAt(spans, frame)));
      if (current !== generation) return null;
      // A paused rerender may never reach tick's playback branch.
      describe();
      state.building = false;
      if (interactive) await startLive();
      else setPlaying(play);
      return current === generation ? scene : null;
    } catch (error) {
      if (current === generation && applicable()) fail(error);
      return null;
    } finally {
      state.building = false;
      state.progress = null;
      updateSeek();
    }
  }

  /**
   * Draws the last run from its first frame and hands every logical frame to
   * `frame(source, index, count)` as a VideoFrame-compatible image of the
   * canvas, taken right after drawing (a WebGPU canvas is only readable in the
   * task that drew it). A frozen wait repeats the previous image: a packet can
   * be decoded only once per stream. Holds the player until done; `frame` may
   * return a promise.
   */
  async function eachFrame(frame) {
    if (!spans.length || state.building || live) throw new Error("Nothing to export: render a scene first.");
    setPlaying(false);
    const count = Math.max(1, Math.ceil(state.timeline.duration * state.timeline.frame_rate - 1e-8));
    state.exporting = true;
    state.canSeek = false;
    let image = null;
    try {
      await exclusive(async () => {
        await resetPlayer();
        for (let i = 0; i < count; i++) {
          const index = packetAt(spans, i);
          if (index !== shown || !image) {
            await showFrame(index);
            image?.close();
            image = new VideoFrame(canvas, { timestamp: 0 });
          }
          await frame(image, i, count);
        }
      });
    } finally {
      image?.close();
      state.exporting = false;
      updateSeek();
      wanted = state.position; // show the playhead's frame again
    }
  }

  /** Forgets the last run: no frames, no timeline (the page shows something else). */
  async function clear() {
    generation++;
    if (liveStarting) python.stopLive().catch(() => {});
    if (live) stopLive();
    setPlaying(false);
    wanted = null;
    await exclusive(() => { packets = []; spans = []; shown = -1; });
    state.timeline = { duration: 0, frame_rate: SIZE.frameRate, entries: [] };
    state.position = 0;
    state.info = "";
    state.details = "";
    updateSeek();
  }

  /** Frees the player and stops the frame loop (the page goes away). */
  function close() {
    closed = true;
    if (live) stopLive({ tellPython: false });
    exclusive(() => { player?.free(); player = null; });
  }

  return { state, run, seek, stepFrame, togglePlay, startLive, stopLive, eachFrame, clear, close };
}
