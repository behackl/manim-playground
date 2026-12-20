import test from "node:test";
import assert from "node:assert/strict";
import { parameters, replacement } from "../app/src/parameters.js";

const slider = "# @slider(-1, 1, step=0.05)";
const checkbox = "#@checkbox";
const color = "# @color";

test("only replace the literal range, including the sign and quotes", () => {
  const code = [
    "# ✨", "degree = -0.5 " + slider, "show_stroke = True " + checkbox, "paint = '#abcdef' " + color,
  ].join("\n");
  const fields = parameters(code);
  assert.deepEqual(fields.map((f) => [f.label, f.type, f.value]), [
    ["Degree", "range", -0.5], ["Show stroke", "checkbox", true], ["Paint", "color", "#abcdef"],
  ]);
  assert.deepEqual(fields.map((f) => code.slice(f.from, f.to)), ["-0.5", "True", "'#abcdef'"]);
  assert.equal(replacement(fields[0], 1), "1.0");
  assert.equal(replacement(fields[1], false), "False");
  assert.equal(replacement(fields[2], "#222222"), "'#222222'");
  assert.equal(replacement(fields[2], "'; run()"), null);
});

test("sliders accept positional, mixed and reordered keyword arguments", () => {
  for (const args of ["0, 10, 0.5", "0,10,step=.5", "0, step = 0.5, max = 10,", "max=10,min=0,step=5e-1"]) {
    const [field] = parameters(`angle = 2.5 # @slider(${args})`);
    assert.deepEqual([field.min, field.max, field.step], [0, 10, 0.5]);
  }
  assert.equal(parameters("x = 0 # @slider(0, 10)")[0].step, 1);
});

test("all controls accept a label, including commas and non-ASCII text", () => {
  const code = [
    'angle = 30 # @slider(0, 360, label="Angle (°)")',
    "radius = 2 # @number(label='Radius, in units')",
    'start_color = RED # @color(label="First stop")',
    'stroke = True # @checkbox(label="Outline")',
    'easing = smooth # @select(linear, smooth, label="Rate function")',
  ].join("\n");
  const fields = parameters(code, { RED: "#FC6255" });
  assert.deepEqual(fields.map((f) => f.label), ["Angle (°)", "Radius, in units", "First stop", "Outline", "Rate function"]);
  assert.equal(fields[2].value, "#FC6255");
  assert.equal(replacement(fields[2], "#55cc22"), '"#55cc22"');
});

test("numbers allow decimals without a step and validate optional bounds", () => {
  const [unbounded] = parameters("x = 2 # @number");
  assert.equal(replacement(unbounded, -12.25), "-12.25");
  assert.equal(replacement(unbounded, NaN), null);
  const [count] = parameters("dots = 3 # @number(min=1, step=1)");
  assert.equal(replacement(count, 0), null);
  assert.equal(replacement(count, 2.2), null);
  assert.equal(replacement(count, 1000), "1000");
  assert.deepEqual(parameters("x = 11 # @number(max=10)"), []);
  assert.deepEqual(parameters("x = 1 # @numberé"), []);
});

test("select inserts only the offered source tokens and preserves strings", () => {
  const [direction] = parameters("direction = RIGHT # @select(LEFT, RIGHT, UP)");
  assert.equal(replacement(direction, "LEFT"), "LEFT");
  assert.equal(replacement(direction, "DOWN"), null);
  assert.equal(replacement(direction, "run()"), null);
  const [shape] = parameters(`shape = 'square' # @select("square", 'two, circles')`);
  assert.deepEqual(shape.options.map((o) => o.title), ["square", "two, circles"]);
  assert.equal(replacement(shape, "'two, circles'"), "'two, circles'");
  assert.equal(parameters("x = -2 # @select(-2, 0, 3)")[0].value, "-2");
});

test("reject malformed ranges, mismatched values and non-literal metadata", () => {
  for (const args of ["", "min=0", "1,0", "0,0", "0,1,0", "0,1,-1", "0,1,2", "0,'1'", "0, 2, NaN",
    "0,1,step=1/2", "0,1,2,3", "0,max=1,2", "0,1,min=0", "0,1,step=1,step=1", "0,1,unknown=1",
    "0,1,label=run()", "0,1,label=''", "0,1,label='a',label='b'", "0,1,step:=1", "0,,1"]) {
    assert.deepEqual(parameters(`x = 0 # @slider(${args})`), [], args);
  }
  for (const value of ["0.01", "-1.1", "2", "1 + 1", "compute()", "True", "0x0", "1, 0"]) {
    assert.deepEqual(parameters("x = " + value + " " + slider), [], value);
  }
  for (const spec of ["select", "select()", "select(BLUE, GREEN)", "select(RED, RED)", "select(RED, foo())",
    "select(RED, f'{foo()}')", "select(RED, other.attr)", "select(RED, BLUE); foo()", "color(1)", "color(label=bad)"]) {
    assert.deepEqual(parameters(`x = RED # @${spec}`, { RED: "#fc6255" }), [], spec);
  }
  assert.deepEqual(parameters("paint = UNKNOWN " + color + "\nname = 'a string' " + color), []);
});

test("skip nested code, strings, duplicate assignments and detached comments", () => {
  for (const code of [
    "def f():\n    a = True " + checkbox,
    "if ok: a = True " + checkbox,
    "'''a = True " + checkbox + "'''",
    "a = True " + checkbox + "\na = False " + checkbox,
    "a = True " + checkbox + "\na = other",
    "a = b = True " + checkbox,
    "a = True\n" + checkbox,
    "a = True; b = True " + checkbox,
    "a = True # @checkbox(label=",
  ]) assert.deepEqual(parameters(code), [], code);
});
