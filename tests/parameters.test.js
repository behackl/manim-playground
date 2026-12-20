import test from "node:test";
import assert from "node:assert/strict";
import { parameters, replacement } from "../app/src/parameters.js";

const slider = '# @param {type: "slider", min: -1, max: 1, step: 0.05}';
const checkbox = '#@param {type:"boolean"}';
const color = '# @param {type:"string"}';

test("Colab annotations select only literal source ranges, including the sign and quotes", () => {
  const code = [
    "# ✨", "degree = -0.5 " + slider, "stroke = True " + checkbox, "paint = '#abcdef' " + color,
  ].join("\n");
  const fields = parameters(code);
  assert.deepEqual(fields.map((f) => [f.name, f.type, f.value]), [
    ["degree", "range", -0.5], ["stroke", "checkbox", true], ["paint", "color", "#abcdef"],
  ]);
  assert.deepEqual(fields.map((f) => code.slice(f.from, f.to)), ["-0.5", "True", "'#abcdef'"]);
  assert.equal(replacement(fields[0], 1), "1.0");
  assert.equal(replacement(fields[1], false), "False");
  assert.equal(replacement(fields[2], "#222222"), "'#222222'");
  assert.equal(replacement(fields[2], "'; run()"), null);
});

test("reject malformed ranges, mismatched values, and invalid metadata", () => {
  for (const spec of ["", "min:0", "min:1,max:0", "min:0,max:0", "min:0,max:1,step:0",
    "min:0,max:1,step:-1", "min:0,max:Infinity", "min:0,max:'1'", "min:0,max:10,step:NaN",
    "min:0,max:2,step:1/2", "min:0,max:1,step:2"]) {
    assert.deepEqual(parameters('x = 0 # @param {type:"slider",' + spec + '}'), [], spec);
  }
  for (const value of ["0.01", "-1.1", "2", "1 + 1", "compute()", "True", "0x0", "1, 0"]) {
    assert.deepEqual(parameters("x = " + value + " " + slider), [], value);
  }
  assert.deepEqual(parameters("paint = RED " + color + "\nname = 'a string' " + color), []);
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
    "a = True # @param {type:",
  ]) assert.deepEqual(parameters(code), [], code);
});
