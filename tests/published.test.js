import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { parseSubmission } from "../publish/server.js";

const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
};
const { beginPublishing, collectionFiles, finishPublishing, publishProblem, usePublished } = await import("../app/src/published.js");
beforeEach(() => storage.clear());

const collection = { id: "c1", title: "Lesson 1" };
const scenes = [{ title: "What is an updater?", code: "a" }, { name: "MyScene", code: "b" }, { title: "Übung: π & <x>", code: "c" }, { title: "???", code: "d" }];
const GIST = "abcdef0123456789";

test("file names keep the order and pass the service's checks", () => {
  assert.deepEqual(collectionFiles({ description: " Read *me* " }, scenes).map((f) => f.name),
    ["README.md", "1_what_is_an_updater.py", "2_my_scene.py", "3_übung_π_x.py", "4_scene.py"]);
  assert.equal(parseSubmission(JSON.stringify(beginPublishing(collection, scenes))).files.length, 4);
});

test("only titles and classes the code doesn't give away are sent", () => {
  const files = collectionFiles({}, [
    { title: "", heading: "From the docstring", name: "A", code: "a" }, { title: "Mine", heading: "From the docstring", name: "A", code: "a" },
    { name: "MyScene", code: "a" }, { heading: "Two in one", name: "B", selection: "A", code: "a" },
  ]);
  assert.deepEqual(files.map(({ title, scene }) => ({ title, scene })), [
    { title: undefined, scene: undefined }, { title: "Mine", scene: undefined },
    { title: "MyScene", scene: undefined }, { title: undefined, scene: "A" },
  ]);
});

test("publishing again updates the same gist and names the files to replace", () => {
  const first = beginPublishing(collection, scenes.slice(0, 2));
  assert.equal(first.gist, null);
  assert.equal(finishPublishing(`#gist=${GIST}&ref=${first.ref}`).updated, false);
  const second = beginPublishing(collection, scenes.slice(1));
  assert.equal(second.gist, GIST);
  assert.deepEqual(second.previous, ["1_what_is_an_updater.py", "2_my_scene.py"]);
  assert.equal(finishPublishing(`#gist=${GIST}&ref=${second.ref}`).updated, true);
  assert.equal(beginPublishing(collection, scenes, { asNew: true }).gist, null);
});

test("a link that is not an answer to a submission changes nothing", () => {
  const { ref } = beginPublishing(collection, scenes);
  assert.equal(finishPublishing(`#gist=${GIST}`), null);
  assert.equal(finishPublishing(`#gist=${GIST}&ref=guess`), null);
  assert.equal(finishPublishing(`#gist=${GIST}&ref=constructor`), null);
  assert.equal(finishPublishing(`#gist=../x&ref=${ref}`), null);
  assert.deepEqual({ ...usePublished().records }, {});
  finishPublishing(`#gist=${GIST}&ref=${ref}`);
  assert.equal(finishPublishing(`#gist=eeeeeeee&ref=${ref}`), null); // works once
  assert.equal(finishPublishing(`#gist=${GIST}`).gist, GIST); // a reload
});

test("a scene on its own, and a copy of the visitor's own gist", () => {
  const single = { id: "s1", title: "MyScene", single: true };
  assert.deepEqual(beginPublishing(single, [scenes[1]]).files.map((f) => f.name), ["my_scene.py"]);
  const source = { gist: GIST, files: ["1_a.py", "README.md", "../odd.py", "ok but#odd.py"] };
  const update = beginPublishing(collection, scenes, { source });
  assert.equal(update.gist, GIST);
  assert.deepEqual(update.previous, ["1_a.py", "README.md"]);
  parseSubmission(JSON.stringify(update));
  assert.equal(beginPublishing(collection, scenes).gist, null);
});

test("what can't be published says why", () => {
  assert.equal(publishProblem(collection, scenes), null);
  assert.match(publishProblem(collection, []), /Add a scene/);
  assert.match(publishProblem(collection, [{ title: "Blank", code: " \n" }]), /“Blank” is empty/);
  assert.match(publishProblem(collection, [{ title: "Big", code: "x".repeat(500_000) }]), /too large/);
});
