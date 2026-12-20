import assert from "node:assert/strict";
import test from "node:test";

import {
  FetchError, chooseFile, fetchGist, fetchRepoFile, parseGhHash, parseGistHash, parseGithubUrl,
  sourceLabel, sourcePath, sourceUrl,
} from "../app/src/remote.js";

const ID = "8f4f20876e1ebcebedff92420d394873";

test("gist hashes", () => {
  assert.deepEqual(parseGistHash(`#${ID}`), { kind: "gist", id: ID, file: null });
  assert.deepEqual(parseGistHash(`#${ID}/circles.py`), { kind: "gist", id: ID, file: "circles.py" });
  assert.deepEqual(parseGistHash(`#/${ID}`), { kind: "gist", id: ID, file: null });
  assert.match(parseGistHash("").error, /No gist/);
  assert.match(parseGistHash("#not-a-gist").error, /not a gist id/);
});

test("pinned gist links round-trip including a file and GitHub anchor", () => {
  const revision = "a".repeat(40);
  const source = { kind: "gist", id: ID, revision, file: "a b.py" };
  assert.deepEqual(parseGistHash(sourcePath(source).slice(5)), source);
  assert.equal(sourcePath(source), `gist/#${ID}@${revision}/a%20b.py`);
  assert.equal(parseGistHash(`#${ID}@${revision}`).file, null);
  assert.match(parseGistHash(`#${ID}@bad/name.py`).error, /revision/);
  assert.deepEqual(parseGithubUrl(sourceUrl({ ...source, owner: "author" })),
    { ...source, file: null, fileHint: "a-b-py" });
  assert.deepEqual(parseGithubUrl(`https://gist.githubusercontent.com/author/${ID}/raw/${revision}/a%20b.py`), source);
});

test("scene names survive sharing without confusing encoded filenames with parameters", () => {
  const gist = { kind: "gist", id: ID, file: "a?b.py", scene: "Circles", revision: "a".repeat(40) };
  assert.deepEqual(parseGistHash(sourcePath(gist).slice(5)), gist);
  const repo = { kind: "gh", owner: "a", repo: "b", ref: "main", path: "test.py", scene: "Δ" };
  assert.deepEqual(parseGhHash(sourcePath(repo).slice(3)), repo);
  assert.match(parseGistHash(`#${ID}/x.py?scene=Bad()`).error, /Invalid/);
});

test("repository hashes", () => {
  assert.deepEqual(parseGhHash("#ManimCommunity/manim/main/example_scenes/basic.py"), {
    kind: "gh", owner: "ManimCommunity", repo: "manim", ref: "main", path: "example_scenes/basic.py",
  });
  assert.equal(parseGhHash("#a/b/v1.0/x%20y.py").path, "x y.py");
  assert.match(parseGhHash("#a/b/main").error, /should end in/);
  assert.match(parseGhHash("#a/b/main/").error, /should end in/);
  assert.match(parseGhHash("#a b/c/main/x.py").error, /not a repository/);
});

test("pasted GitHub URLs", () => {
  const gist = { kind: "gist", id: ID, file: null };
  assert.deepEqual(parseGithubUrl(ID), gist);
  assert.deepEqual(parseGithubUrl(`https://gist.github.com/behackl/${ID}`), { ...gist, fileHint: null });
  assert.deepEqual(parseGithubUrl(`gist.github.com/${ID}#file-circles-py`), { ...gist, fileHint: "circles-py" });
  assert.deepEqual(parseGithubUrl(`https://gist.githubusercontent.com/behackl/${ID}/raw/abc123/squares.py`),
                   { ...gist, file: "squares.py" });
  const file = { kind: "gh", owner: "ManimCommunity", repo: "manim", ref: "main", path: "example_scenes/basic.py" };
  assert.deepEqual(parseGithubUrl("https://github.com/ManimCommunity/manim/blob/main/example_scenes/basic.py"), file);
  assert.deepEqual(parseGithubUrl("github.com/ManimCommunity/manim/blob/main/example_scenes/basic.py"), file);
  assert.deepEqual(
    parseGithubUrl("https://raw.githubusercontent.com/ManimCommunity/manim/refs/heads/main/example_scenes/basic.py"), file);
  assert.equal(parseGithubUrl("https://github.com/ManimCommunity/manim"), null);
  assert.equal(parseGithubUrl("https://example.com/x.py"), null);
  assert.equal(parseGithubUrl("hello"), null);
});

test("addresses round-trip", () => {
  const gist = { kind: "gist", id: ID, file: "circles.py" };
  assert.equal(sourcePath(gist), `gist/#${ID}/circles.py`);
  assert.deepEqual(parseGistHash(sourcePath(gist).slice(5)), gist);
  const file = { kind: "gh", owner: "a", repo: "b", ref: "v1", path: "dir/my scene.py" };
  assert.equal(sourcePath(file), "gh/#a/b/v1/dir/my%20scene.py");
  assert.deepEqual(parseGhHash(sourcePath(file).slice(3)), file);
  assert.equal(sourceUrl(gist), `https://gist.github.com/${ID}#file-circles-py`);
  assert.equal(sourceUrl(file), "https://github.com/a/b/blob/v1/dir/my scene.py");
  assert.equal(sourceLabel(gist), "gist 8f4f208: circles.py");
});

const respond = (status, body, headers = {}) => ({
  status, ok: status >= 200 && status < 300,
  headers: { get: (name) => headers[name.toLowerCase()] ?? null },
  json: async () => body, text: async () => body,
});

test("a gist's Python files; truncated ones from the raw URL", async () => {
  const gist = {
    owner: { login: "behackl" }, description: "two scenes", html_url: "https://gist.github.com/x",
    files: {
      "README.md": { filename: "README.md", content: "# hi" },
      "a.py": { filename: "a.py", content: "class A(Scene): pass" },
      "b.py": { filename: "b.py", content: "partial", truncated: true, size: 5000, raw_url: "https://raw/b.py" },
    },
  };
  const fetcher = async (url) => url.startsWith("https://api.github.com/") ? respond(200, gist)
    : respond(200, "class B(Scene): pass", { "content-length": "20" });
  const result = await fetchGist(ID, fetcher);
  assert.deepEqual(result.files.map((f) => [f.name, f.content]),
                   [["a.py", "class A(Scene): pass"], ["b.py", "class B(Scene): pass"]]);
  assert.equal(result.owner, "behackl");
});

test("gist files follow natural filename order within a revision", async () => {
  const files = ["10_materials.py", "2 gradients.py", "1_colors.py"]
    .map((filename) => ({ filename, content: "pass" }));
  const gist = await fetchGist(ID, async () => respond(200, {
    history: [{ version: "abc" }, { version: "def" }], files,
  }));
  assert.equal(gist.revision, "abc");
  assert.deepEqual(gist.files.map((file) => file.name), ["1_colors.py", "2 gradients.py", "10_materials.py"]);
  const source = { kind: "gist", id: ID, file: gist.files[1].name };
  assert.deepEqual(parseGistHash(sourcePath(source).slice(5)), source);
});

test("a missing or mismatched revision never opens a different file", async () => {
  const revision = "a".repeat(40);
  const pinned = { revision, file: "a.py" };
  const get = (url) => {
    assert.equal(url, `https://api.github.com/gists/${ID}/${revision}`);
    return respond(200, { history: [{ version: revision }] });
  };
  assert.equal((await fetchGist(ID, get, pinned)).revision, revision);
  await assert.rejects(fetchGist(ID, () => respond(404, {}), pinned), /unavailable/);
  const latest = { history: [{ version: "b".repeat(40) }], files: {
    "a.py": { filename: "a.py", raw_url: "https://example.com/raw/other/a.py", content: "new" },
  } };
  await assert.rejects(fetchGist(ID, () => respond(200, latest), pinned), /different revision/);
  const raw = (url) => url.endsWith(revision) ? respond(422, {}) : respond(200, latest);
  await assert.rejects(fetchGist(ID, raw, pinned), /unavailable/);
  latest.files["a.py"].raw_url = `https://example.com/raw/${revision}/a.py`;
  assert.equal((await fetchGist(ID, raw, pinned)).revision, latest.history[0].version);
});

test("feedback in pyproject.toml is optional and HTTPS only", async () => {
  const config = (url) => `[tool.manim-playground]\nfeedback-url = "${url}"`;
  const load = (content) => fetchGist(ID, async () => respond(200, {
    files: { "pyproject.toml": { filename: "pyproject.toml", content }, "a.py": { filename: "a.py", content: "pass" } },
  }));
  assert.equal((await load(config("https://example.org/review"))).feedback.href, "https://example.org/review");
  for (const text of [undefined, "[bad", config("javascript:alert(1)"), config("http://example.org"),
                      config("https://name:secret@example.org"), config("/local")]) {
    const gist = await load(text);
    assert.equal(gist.feedback, null);
    assert.equal(gist.files[0].name, "a.py");
  }
});

test("gist errors are for people", async () => {
  await assert.rejects(fetchGist(ID, async () => respond(404, {})), (e) => e instanceof FetchError && /no gist/.test(e.message));
  const reset = String(Math.floor(Date.now() / 1000) + 600);
  await assert.rejects(
    fetchGist(ID, async () => respond(403, {}, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset })),
    /60 gist requests an hour.*10 min/);
  await assert.rejects(fetchGist(ID, async () => { throw new TypeError("Failed to fetch"); }), /offline/);
});

test("repository files", async () => {
  const urls = [];
  const fetcher = async (url) => { urls.push(url); return respond(200, "from manim import *"); };
  assert.equal(await fetchRepoFile({ owner: "a", repo: "b", ref: "main", path: "x y.py" }, fetcher), "from manim import *");
  assert.equal(urls[0], "https://raw.githubusercontent.com/a/b/main/x%20y.py");
  await assert.rejects(fetchRepoFile({ owner: "a", repo: "b", ref: "main", path: "x.py" }, async () => respond(404, "")),
                       /has no file x.py at main/);
  await assert.rejects(
    fetchRepoFile({ owner: "a", repo: "b", ref: "main", path: "x.py" },
                  async () => respond(200, "", { "content-length": "5000000" })),
    /too large/);
});

test("which gist file to open", () => {
  const files = [{ name: "squares.py" }, { name: "circles.py" }];
  assert.equal(chooseFile(files, "circles.py").name, "circles.py");
  assert.equal(chooseFile(files, "nope.py"), null);
  assert.equal(chooseFile(files, null), null);
  assert.equal(chooseFile(files, null, "circles-py").name, "circles.py");
  assert.equal(chooseFile([files[0]], null).name, "squares.py");
});
