import assert from "node:assert/strict";
import test from "node:test";

import { sceneError } from "../app/src/traceback.js";

test("an error in construct", () => {
  const error = sceneError(`Traceback (most recent call last):
  File "/home/pyodide/site/manim/manager.py", line 745, in construct
    self.scene.construct()
    ~~~~~~~~~~~~~~~~~~~~^^
  File "<scene>", line 7, in construct
NameError: name 'Foo' is not defined
`);
  assert.deepEqual(error, {
    line: 7, column: null, caretText: null, message: "NameError: name 'Foo' is not defined", frames: [7],
  });
});

test("a syntax error has a column", () => {
  const error = sceneError(`Traceback (most recent call last):
  File "/home/pyodide/site/manim_web.py", line 151, in run
    exec(compile(code, "<scene>", "exec"), namespace)
         ~~~~~~~^^^^^^^^^^^^^^^^^^^^^^^^^
  File "<scene>", line 5
    self.play(Create(Circle())
             ^
SyntaxError: '(' was never closed
`);
  assert.equal(error.line, 5);
  assert.equal(error.column, 9);
  assert.equal(error.message, "SyntaxError: '(' was never closed");
});

test("the deepest frame in the scene, through a helper", () => {
  const error = sceneError(`Traceback (most recent call last):
  File "<scene>", line 9, in construct
  File "<scene>", line 4, in helper
ZeroDivisionError: division by zero
`);
  assert.equal(error.line, 4);
  assert.deepEqual(error.frames, [9, 4]);
});

test("an error inside manim points at the scene's call; module paths go", () => {
  const error = sceneError(`Traceback (most recent call last):
  File "<scene>", line 5, in construct
  File "/home/pyodide/site/manim/mobject/mobject.py", line 1591, in shift
    mob.points = mob.points + total_vector
                 ~~~~~~~~~~~^~~~~~~~~~~~~~
numpy._core._exceptions._UFuncNoLoopError: ufunc 'add' did not contain a loop
`);
  assert.equal(error.line, 5);
  assert.equal(error.message, "_UFuncNoLoopError: ufunc 'add' did not contain a loop");
});

test("not about the scene", () => {
  assert.equal(sceneError("No Scene subclass found in the code."), null);
  assert.equal(sceneError(undefined), null);
});

test("what the browser version can't do is said in words", async () => {
  const { browserLimit } = await import("../app/src/traceback.js");
  const say = (line) => browserLimit(`Traceback (most recent call last):\n  File "x", line 1\n${line}\n`);
  assert.equal(say("manim.renderer.protocol.CapabilityError: The wgpu renderer cannot draw images yet."), "The browser version can’t draw images yet.");
  assert.match(say("manim.renderer.protocol.CapabilityError: The wgpu renderer does not draw density point clouds yet."), /can’t draw density point clouds yet/);
  assert.equal(say("NotImplementedError: boolean operations such as Union and Difference (pathops.Path) is not available in the browser"),
    "The browser version doesn’t have boolean operations such as Union and Difference.");
  assert.match(say("ModuleNotFoundError: No module named 'pandas'"), /Python package “pandas”/);
  assert.equal(say("NameError: name 'Circel' is not defined"), null);
  assert.equal(browserLimit("Offline"), null);
});
