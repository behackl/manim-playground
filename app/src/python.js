import { completeFromList } from "@codemirror/autocomplete";
import { completion } from "./editor.js";

// The page's side of Python, which runs in a worker (python.worker.js). Every
// call returns a promise; `stop()` terminates the worker (a scene that runs
// too long, or forever) and starts a fresh one.

export class Stopped extends Error {
  name = "Stopped";
}

/**
 * Starts Python. `status(text)` gets progress messages while it loads (again
 * after a stop); `note(text)` what a run is doing besides running (loading
 * MathJax). `await python.ready` before the first call.
 */
export function startPython(status, note = () => {}) {
  let worker, pending, nextId = 0, running = 0;
  const python = { ready: null };

  function start() {
    worker = new Worker(new URL("./python.worker.js", import.meta.url), { type: "module" });
    pending = new Map();
    let loaded, failed;
    python.ready = new Promise((resolve, reject) => { loaded = resolve; failed = reject; });
    worker.onmessage = ({ data }) => {
      if (data.type === "status") return status(data.text);
      if (data.type === "failed") return failed(new Error(data.error));
      if (data.type === "names") {
        completion.fromNames = completeFromList(
          data.names.map(([label, type]) => ({ label, type, boost: type === "class" ? 1 : 0 })));
        return;
      }
      const call = pending.get(data.id);
      if (!call) return;
      if (data.type === "packet") return call.onPacket?.(data.bytes);
      if (data.type === "progress") return "text" in data ? note(data.text) : call.onProgress?.(data);
      pending.delete(data.id);
      if ("error" in data) call.reject(new Error(data.error));
      else call.resolve(data.result);
    };
    // A module worker that fails to load (or to import a module) ends up here.
    worker.onerror = (event) => {
      event.preventDefault?.();
      failed(new Error(event.message || "The Python worker failed to load (see the browser console)."));
    };
    worker.onmessageerror = () => failed(new Error("A message from the Python worker could not be read."));
    call("ready").then(loaded, failed);
  }

  function call(type, args = {}, listeners = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, ...listeners });
      worker.postMessage({ id, type, ...args });
    });
  }

  /**
   * Renders the last scene in `code`; `onPacket(bytes)` gets every frame's
   * packet, and null when the run starts over (the packets so far are void).
   * `onProgress({ seconds, play, animations })`: the scene time rendered so
   * far, and which play or wait call it is at.
   */
  python.run = async (code, options, onPacket, onProgress) => {
    running++;
    try {
      return await call("run", { code, ...options }, { onPacket, onProgress });
    } finally {
      running--;
    }
  };
  python.startLive = () => call("startLive");
  python.step = (dt, events) => call("step", { dt, events });
  python.stopLive = () => call("stopLive");
  /** Ends the worker and fails what's pending; `start()` gives a fresh one. */
  function end() {
    worker?.terminate();
    worker = null;
    // Rejecting the pending run also counts it out of `running`.
    for (const { reject } of pending.values()) reject(new Stopped("Stopped."));
    pending.clear();
  }
  python.stop = () => {
    end();
    start();
    warmed = false;
  };
  /** For good: the page goes away, or startup failed and only the editor remains. */
  python.close = () => {
    completion.jedi = null;
    completion.help = null;
    completion.warmUp = () => {};
    end();
  };

  // Jedi in the worker; while a scene runs, the editor completes from manim's names.
  completion.jedi = async (code, line, column) =>
    running > 0 ? null : call("complete", { code, line, column });
  completion.help = (args) => running > 0 ? null : call("help", args);
  // The editor was used: completion loads in the background (once per worker).
  let warmed = false;
  completion.warmUp = () => {
    if (warmed) return;
    warmed = true;
    python.ready.then(() => call("warmUp")).catch(() => {});
  };

  start();
  return python;
}
