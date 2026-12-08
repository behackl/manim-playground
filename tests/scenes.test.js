import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

// scenes.js keeps its list in localStorage; a Map stands in for it.
const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
};
const { sceneName, useScenes } = await import("../src/scenes.js");

const EXAMPLES = [{ id: "text", title: "Text" }, { id: "throw", title: "Throw balls" }];
beforeEach(() => storage.clear());

test("a scene is named after its last Scene class", () => {
  assert.equal(sceneName("from manim import *\nclass A(Scene): pass\nclass B(ThreeDScene): pass\n"), "B");
  assert.equal(sceneName("print(1)"), "Untitled");
});

test("unedited scenes go when another one is added or opened", () => {
  const scenes = useScenes(EXAMPLES);
  const first = scenes.add("class First(Scene): pass");
  scenes.update("class Edited(Scene): pass");
  scenes.add("class Second(Scene): pass");
  const third = scenes.add("class Third(Scene): pass");
  assert.deepEqual(scenes.store.list.map((s) => s.name), ["Third", "Edited"]);
  scenes.open(first.id);
  assert.deepEqual(scenes.store.list.map((s) => s.name), ["Edited"]);
  assert.equal(scenes.store.list.find((s) => s.id === third.id), undefined);
});

test("scenes survive a reload; removing the current one picks another", () => {
  const scenes = useScenes(EXAMPLES);
  scenes.add("class A(Scene): pass");
  scenes.update("class A(Scene): x = 1");
  const b = scenes.add("class B(Scene): pass", "text");
  scenes.update("class B(Scene): x = 1");
  const reloaded = useScenes(EXAMPLES);
  assert.equal(reloaded.current().id, b.id);
  assert.equal(reloaded.current().example, "text");
  reloaded.remove(b.id);
  assert.equal(reloaded.current().name, "A");
});

test("drafts from before scenes become scenes", () => {
  storage.set("manim.playground.workbench.v1", JSON.stringify({
    selected: "Text",
    drafts: { "Text": "class Hello(Scene): pass", "Interactive: throw balls": "class Throw(Scene): pass" },
  }));
  const scenes = useScenes(EXAMPLES);
  assert.deepEqual(scenes.store.list.map((s) => [s.name, s.example]).sort(),
                   [["Hello", "text"], ["Throw", "throw"]]);
});

test("broken storage starts empty", () => {
  storage.set("manim.playground.scenes.v1", "{not json");
  assert.deepEqual(useScenes(EXAMPLES).store.list, []);
});

test("scenes from links wait to be trusted", () => {
  const scenes = useScenes(EXAMPLES);
  const own = scenes.add("class Own(Scene): pass");
  const shared = scenes.add("class Shared(Scene): pass", null, { kind: "gist", id: "abc", file: "a.py" });
  assert.equal(own.trusted, true);
  assert.equal(shared.trusted, false);
  scenes.trust(shared.id);
  assert.equal(useScenes(EXAMPLES).current().trusted, true);
  assert.deepEqual(useScenes(EXAMPLES).current().origin, { kind: "gist", id: "abc", file: "a.py" });
});

test("a title of the user's own, else the class name", async () => {
  const { displayName } = await import("../src/scenes.js");
  const scenes = useScenes(EXAMPLES);
  const scene = scenes.add("class MyScene(Scene): pass");
  assert.equal(displayName(scene), "MyScene");
  scenes.rename("  Spiral   study ");
  assert.equal(displayName(scenes.current()), "Spiral study");
  // the class follows the code, the title stays
  scenes.update("class Spiral(Scene): pass");
  assert.equal(scenes.current().name, "Spiral");
  assert.equal(displayName(scenes.current()), "Spiral study");
  // a named scene is kept like an edited one
  scenes.add("class Other(Scene): pass");
  assert.deepEqual(scenes.store.list.map(displayName), ["Other", "Spiral study"]);
  scenes.open(scenes.store.list[1].id);
  scenes.rename("");
  assert.equal(displayName(scenes.current()), "Spiral");
  assert.equal(displayName(useScenes(EXAMPLES).current()), "Spiral");
  const fromGist = scenes.add("class Circles(Scene): pass", null, { kind: "gist", id: "a", file: "circles.py" }, "circles");
  assert.equal(displayName(fromGist), "circles");
});
