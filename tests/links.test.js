import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { parseSceneHash, scenePath } from "../app/src/links.js";

const hashOf = (path) => path.slice(path.indexOf("#"));
const pack = (value) => `#1${deflateRawSync(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url")}z`;

test("a scene comes back from its link as it was", async () => {
  for (const scene of [
    { code: "from manim import *\nclass Ü(Scene): pass  # 😀\r\n\t", title: "Größe & <b>", selection: "Ü" },
    { code: "x", title: "", selection: "" },
  ]) {
    const path = await scenePath(scene);
    assert.match(path, /^scene\/#1[\w-]+z$/);
    assert.deepEqual(await parseSceneHash(hashOf(path)), scene);
  }
});

test("links of ordinary scenes are short enough for chat apps", async () => {
  const length = async (name) => (await scenePath({
    code: readFileSync(new URL(`../app/src/examples/${name}.py`, import.meta.url), "utf8"),
  })).length;
  assert.ok(await length("graph_with_an_updater") < 800);
  assert.ok(await length("sine_from_the_unit_circle") < 1500);
});

test("a cut off link says so", async () => {
  const hash = hashOf(await scenePath({ code: "class A(Scene): pass\n".repeat(20) }));
  for (const broken of [hash.slice(0, -1), hash.slice(0, 40), `${hash.slice(0, 40)}z`, "#1z", "#1!!z", "#x", `${hash}…`]) {
    await assert.rejects(parseSceneHash(broken), /incomplete/, broken);
  }
  await assert.rejects(parseSceneHash("#"), /no scene/);
  await assert.rejects(parseSceneHash("#2abcz"), /newer version/);
});

test("nothing in a link is trusted", async () => {
  await assert.rejects(parseSceneHash(pack(JSON.stringify({ code: "a".repeat(50_000_000) }))), /too large/);
  for (const value of ["null", "[]", '"x"', { code: 1 }, { code: " " }, {}]) {
    await assert.rejects(parseSceneHash(pack(value)), /no scene/);
  }
  assert.deepEqual(await parseSceneHash(pack({ code: "x", title: { a: 1 }, scene: "A; B", trusted: true, collection: "c" })),
    { code: "x", title: "", selection: "" });
  assert.equal((await parseSceneHash(pack({ code: "x", title: ` a\n${"b".repeat(500)}` }))).title.length, 80);
});
