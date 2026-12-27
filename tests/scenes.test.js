import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

// scenes.js keeps its list in localStorage; a Map stands in for it.
const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
};
const { sceneName, useScenes } = await import("../app/src/scenes.js");

const EXAMPLES = [{ id: "text", title: "Text" }, { id: "throw", title: "Throw balls" }];
beforeEach(() => storage.clear());

test("a scene is named after its last Scene class", () => {
  assert.equal(sceneName("from manim import *\nclass A(Scene): pass\nclass B(ThreeDScene): pass\n"), "B");
  assert.equal(sceneName("print(1)"), "Untitled");
});

test("a class choice persists with its draft, separately from the last scene name", () => {
  const scenes = useScenes(EXAMPLES);
  const scene = scenes.add("class A(Scene): pass\nclass B(Scene): pass\nclass Helper(Circle): pass");
  assert.equal(scene.name, "B");
  scenes.select("A");
  scenes.add("pass");
  const restored = useScenes(EXAMPLES).open(scene.id);
  assert.equal(restored.selection, "A");
  assert.equal(restored.name, "B");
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

const first = { kind: "gist", id: "abc", file: "a.py", revision: "v1" };

test("a round trip restores one edited gist draft, including after reload", () => {
  const scenes = useScenes(EXAMPLES);
  const a = scenes.openGist(first, "original");
  scenes.update("my changes");
  scenes.trust(a.id);
  const b = scenes.openGist({ ...first, file: "b.py" }, "original");
  assert.equal(b.trusted, false);
  const reloaded = useScenes(EXAMPLES);
  const draft = reloaded.openGist(first, "original");
  assert.equal(draft.id, a.id);
  assert.equal(draft.code, "my changes");
  assert.equal(draft.original, "original");
  assert.equal(draft.trusted, true);
  assert.equal(reloaded.store.list.length, 1);
  reloaded.update(draft.original);
  assert.equal(draft.trusted, false);
});

test("an upstream change never replaces or inherits trust from an edited draft", () => {
  const scenes = useScenes(EXAMPLES);
  const old = scenes.openGist(first, "original");
  scenes.update("local");
  scenes.trust(old.id);
  for (const [source, code] of [
    [{ ...first, revision: "v2" }, "original"],
    [{ ...first, revision: "v3" }, "local"],
    [{ ...first, id: "def" }, "original"],
    [first, "different text"],
  ]) {
    const next = scenes.openGist(source, code);
    assert.notEqual(next.id, old.id);
    assert.equal(next.trusted, false);
    assert.equal(next.original, code);
  }
  assert.equal(scenes.openGist(first, "original").code, "local");
});

test("a title of the user's own, else the class name", async () => {
  const { displayName } = await import("../app/src/scenes.js");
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

// -- collections -------------------------------------------------------------------------
const code = (name) => `class ${name}(Scene): pass`;
function withCollection(...names) {
  const scenes = useScenes(EXAMPLES);
  const { id } = scenes.addCollection("Lesson");
  for (const name of names) scenes.moveTo(scenes.add(code(name)).id, id);
  const order = (from = scenes) => from.members(id).map((s) => s.name);
  return { scenes, id, order };
}

test("a collection keeps its scenes in order, across reloads", () => {
  const { scenes, id, order } = withCollection("A", "B", "C");
  assert.deepEqual(order(), ["A", "B", "C"]);
  const [a, , c] = scenes.members(id);
  scenes.reorder(c.id, -1);
  scenes.reorder(a.id, -1); // already first
  assert.deepEqual(order(), ["A", "C", "B"]);
  scenes.renameCollection(id, "  Two   words ");
  scenes.renameCollection(id, " ");
  const reloaded = useScenes(EXAMPLES);
  assert.deepEqual(order(reloaded), ["A", "C", "B"]);
  assert.equal(reloaded.collection(id).title, "Two words");
});

test("edited scenes are never dropped for newer ones", () => {
  const { scenes, order } = withCollection("A", "B");
  for (let i = 0; i < 30; i++) {
    scenes.add(code(`S${i}`));
    scenes.update(`${code(`S${i}`)}\n`);
  }
  assert.deepEqual(order(), ["A", "B"]);
  assert.equal(useScenes(EXAMPLES).store.list.filter((s) => !s.collection).length, 30);
});

test("removing from a collection keeps the scene; deleting the collection doesn't", () => {
  const { scenes, id, order } = withCollection("A", "B", "C");
  const [a, b] = scenes.members(id);
  scenes.moveTo(a.id, null);
  scenes.remove(b.id);
  assert.deepEqual(order(), ["C"]);
  scenes.removeCollection(id);
  assert.deepEqual(scenes.store.list.map((s) => s.name), ["A"]);
  assert.equal(scenes.current().name, "A");
});

test("a damaged collection keeps every scene that is there", () => {
  const { id } = withCollection("A", "B");
  const saved = JSON.parse(storage.get("manim.playground.scenes.v1"));
  saved.collections[0].order = ["gone", saved.collections[0].order[1]];
  saved.list.push({ id: "x", code: code("X"), name: "X", edited: 1, collection: "unknown" });
  storage.set("manim.playground.scenes.v1", JSON.stringify(saved));
  const scenes = useScenes(EXAMPLES);
  assert.deepEqual(scenes.members(id).map((s) => s.name), ["B", "A"]);
  assert.equal(scenes.store.list.find((s) => s.id === "x").collection, undefined);
});

test("two tabs keep each other's changes", () => {
  const { scenes: first, id, order } = withCollection("A", "B");
  const second = useScenes(EXAMPLES);
  second.open(second.members(id)[0].id);
  second.update(code("Edited"));
  first.sync(storage.get("manim.playground.scenes.v1"));
  assert.deepEqual(order(first), ["Edited", "B"]);
  // The scene open here stays when the other tab deletes it.
  const open = first.current().id;
  second.remove(open);
  first.sync(storage.get("manim.playground.scenes.v1"));
  assert.equal(first.current().id, open);
  assert.deepEqual(order(first), ["Edited", "B"]);
});

test("a gist link opens its own draft, not the copy in a collection", () => {
  const scenes = useScenes(EXAMPLES);
  const { id } = scenes.addCollection();
  const copy = scenes.openGist(first, "original");
  scenes.moveTo(copy.id, id);
  assert.notEqual(scenes.openGist(first, "original").id, copy.id);
});

test("a scene is named by its docstring until the user names it", async () => {
  const { displayName } = await import("../app/src/scenes.js");
  const scenes = useScenes(EXAMPLES);
  const scene = scenes.add(`"""Two circles\n\nPress Run."""\n${code("A")}`);
  assert.equal(displayName(scenes.current()), "Two circles");
  scenes.update(`"""Three circles"""\n${code("A")}`);
  assert.equal(displayName(scenes.current()), "Three circles");
  scenes.rename("Mine");
  assert.equal(displayName(scenes.current()), "Mine");
  scenes.rename("");
  scenes.update(code("A"));
  assert.equal(displayName(scenes.current()), "A");
  assert.equal(scene.name, "A");
});

test("deleting a scene can be undone, also in a collection", () => {
  const { scenes, id, order } = withCollection("A", "B", "C");
  const before = JSON.stringify(scenes.members(id));
  const removed = scenes.remove(scenes.members(id)[1].id);
  assert.deepEqual(order(), ["A", "C"]);
  scenes.restore(removed);
  scenes.restore(removed); // once is enough
  assert.deepEqual(order(), ["A", "B", "C"]);
  assert.equal(JSON.stringify(scenes.members(id)), before);
  assert.deepEqual(order(useScenes(EXAMPLES)), ["A", "B", "C"]);
  // The collection went in the meantime: the scene comes back on its own.
  const again = scenes.remove(scenes.members(id)[0].id);
  scenes.removeCollection(id);
  scenes.restore(again);
  assert.deepEqual(scenes.store.list.map((s) => [s.name, s.collection]), [["A", undefined]]);
  assert.equal(scenes.remove("unknown"), null);
});

test("a scene from a link is not trusted, and the link opens the visitor's draft again", () => {
  const scenes = useScenes(EXAMPLES);
  const shared = { code: code("Shared"), title: "Look", selection: "Shared" };
  const opened = scenes.openLink(shared);
  assert.equal(opened.trusted, false);
  assert.equal(opened.selection, "Shared");
  scenes.update(code("Edited"));
  scenes.add(code("Other"));
  const draft = useScenes(EXAMPLES).openLink(shared);
  assert.equal(draft.id, opened.id);
  assert.equal(draft.name, "Edited");
});

test("a copy is the user's own, but as trusted as the original", () => {
  const scenes = useScenes(EXAMPLES);
  const copy = scenes.copy({ code: code("A"), title: "Mine", trusted: false }, first);
  assert.equal(copy.origin, null);
  assert.equal(copy.trusted, false);
  assert.deepEqual({ ...copy.copied }, first);
  scenes.trust(copy.id);
  scenes.add(code("B"));
  scenes.add(code("C"));
  assert.ok(scenes.store.list.some((s) => s.id === copy.id), "stays without an edit");
  assert.notEqual(scenes.openGist(first, code("A")).id, copy.id);
});
