import assert from "node:assert/strict";
import test from "node:test";
import { sceneClasses, selectionError } from "../app/src/classes.js";

test("only top-level scene candidates, including qualified bases and subclasses", () => {
  const code = `"""class NotReal(Scene): pass"""
class Helper(Circle): pass
class First(Scene): pass
class Child(First): pass
@decorate
class Second(Mixin, mn.ThreeDScene): pass
def make():
    class Nested(Scene): pass
`;
  assert.deepEqual(sceneClasses(code), ["First", "Child", "Second"]);
  assert.deepEqual(sceneClasses("class Helper: pass"), []);
});

test("a missing or ambiguous choice is never replaced with the default", () => {
  const names = sceneClasses("class A(Scene): pass\nclass A(Scene): pass\nclass B(Scene): pass");
  assert.match(selectionError(names, "A"), /distinct names/);
  assert.match(selectionError(names, "Renamed"), /not found/);
  assert.equal(selectionError(names, "B"), "");
  assert.equal(selectionError(names, ""), "");
});
