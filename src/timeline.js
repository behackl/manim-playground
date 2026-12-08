// Timeline entries describe scene time; packet indices only describe decoding.

/** The packet to show at a logical frame. */
export function packetAt(spans, logicalFrame) {
  let lo = 0, hi = spans.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (spans[mid][0] <= logicalFrame) lo = mid + 1;
    else hi = mid;
  }
  // A skipped interval holds the previous frame. Before the first output,
  // show the first available frame, and show nothing when there is no output.
  return spans[Math.max(0, lo - 1)]?.[2] ?? -1;
}

/** Whether going from packet `shown` to `target` needs a reset, and where to start decoding. */
export function seekPlan(shown, target, every) {
  const checkpoint = every > 0 ? Math.floor(target / every) * every : 0;
  const reset = shown < checkpoint || shown > target;
  return { reset, first: reset ? checkpoint : shown + 1 };
}

function tickInterval(duration) {
  const approx = duration / 6;
  const base = 10 ** Math.floor(Math.log10(approx));
  return ([1, 2, 5, 10].find((factor) => factor * base >= approx) ?? 10) * base;
}

/**
 * A short label for an animation's type as the timeline records it
 * (`manim.animation.creation.Create`): its class name, but `animate` for
 * `.animate` (manim's private `_MethodAnimation`), and no leading underscore
 * on other private classes.
 */
export function animationLabel(type) {
  const name = type.split(".").at(-1);
  if (name === "_MethodAnimation") return "animate";
  return name.replace(/^_+/, "") || name;
}

const percent = (seconds, duration) => 100 * Math.max(0, Math.min(1, seconds / duration));

/** Ruler labels: about six round steps. `left` is in percent of the duration. */
export function rulerTicks(duration) {
  if (!(duration > 0)) return [];
  const step = tickInterval(duration);
  const ticks = [];
  for (let i = 0; i * step <= duration; i++) {
    const left = percent(i * step, duration);
    ticks.push({ left, label: `${+(i * step).toPrecision(4)}s`, flip: left > 85 });
  }
  return ticks;
}

/** Sections (points) and blocks (plays and waits), placed in percent. */
export function timelineMarks(timeline) {
  const sections = [], blocks = [];
  const { duration } = timeline;
  if (!(duration > 0)) return { sections, blocks };
  for (const entry of timeline.entries) {
    const left = percent(entry.start, duration);
    if (entry.kind === "section") {
      sections.push({ left, name: entry.name });
    } else if (entry.kind === "play" || entry.kind === "wait") {
      const names = entry.animations.map(({ type }) => animationLabel(type)).join(" + ");
      const label = entry.kind === "wait" ? "Wait" : names || "Play";
      blocks.push({
        left,
        width: Math.max(0, percent(entry.end, duration) - left),
        kind: entry.kind,
        skipped: !!entry.skipped,
        label,
        title: `${label} · ${entry.start.toFixed(2)}–${entry.end.toFixed(2)} s${entry.skipped ? " · skipped" : ""}`,
      });
    }
  }
  return { sections, blocks };
}
