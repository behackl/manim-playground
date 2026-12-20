import assert from "node:assert/strict";
import test from "node:test";

import { packetAt, rulerTicks, seekPlan, timelineMarks } from "../app/src/timeline.js";

test("a frozen wait covers many frames without advancing the packet", () => {
  const spans = [[0, 1, 0], [1, 60, 1], [61, 1, 2]];
  assert.equal(packetAt(spans, 0), 0);
  assert.equal(packetAt(spans, 1), 1);
  assert.equal(packetAt(spans, 60), 1);
  assert.equal(packetAt(spans, 61), 2);
});

test("skipped spans hold the previous output and empty output has no target", () => {
  const spans = [[3, 1, 0], [10, 1, 2]];
  assert.equal(packetAt([], 9), -1);
  assert.equal(packetAt(spans, 0), 0);
  assert.equal(packetAt(spans, 9), 0);
  assert.equal(packetAt(spans, 10), 2);
  assert.equal(packetAt(spans, 25), 2);
});

test("a jump never replays older chunks", () => {
  assert.deepEqual(seekPlan(-1, 126, 60), { reset: true, first: 120 });
  assert.deepEqual(seekPlan(126, 122, 60), { reset: true, first: 120 });
  assert.deepEqual(seekPlan(122, 126, 60), { reset: false, first: 123 });
  assert.deepEqual(seekPlan(59, 60, 60), { reset: true, first: 60 });
  assert.deepEqual(seekPlan(126, 62, 0), { reset: true, first: 0 });
});

test("the ruler steps in round numbers", () => {
  assert.deepEqual(rulerTicks(0), []);
  assert.deepEqual(rulerTicks(6).map((t) => t.label), ["0s", "1s", "2s", "3s", "4s", "5s", "6s"]);
  assert.deepEqual(rulerTicks(13).map((t) => t.label), ["0s", "5s", "10s"]);
  assert.equal(rulerTicks(6).at(-1).flip, true);
});

test("blocks and sections are placed in percent of the duration", () => {
  const { sections, blocks } = timelineMarks({
    duration: 4,
    entries: [
      { kind: "section", name: "intro", start: 0 },
      { kind: "play", start: 0, end: 1, animations: [{ type: "manim.animation.creation.Create" }] },
      { kind: "wait", start: 1, end: 3, animations: [], skipped: true },
      { kind: "play", start: 3, end: 4, animations: [] },
    ],
  });
  assert.deepEqual(sections, [{ left: 0, name: "intro" }]);
  assert.deepEqual(blocks.map((b) => [b.left, b.width, b.label, b.skipped]), [
    [0, 25, "Create", false],
    [25, 50, "Wait", true],
    [75, 25, "Play", false],
  ]);
  assert.equal(blocks[1].title, "Wait · 1.00–3.00 s · skipped");
});

test("animation labels", async () => {
  const { animationLabel } = await import("../app/src/timeline.js");
  assert.equal(animationLabel("manim.animation.creation.Create"), "Create");
  assert.equal(animationLabel("manim.animation.transform._MethodAnimation"), "animate");
  assert.equal(animationLabel("manim.animation.speedmodifier._Private"), "Private");
  assert.equal(animationLabel("MyAnimation"), "MyAnimation");
});
