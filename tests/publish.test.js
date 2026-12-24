import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { createMockGithub } from "../publish/mock-github.js";
import { fetchGist } from "../app/src/remote.js";
import { createPublisher, gistBody, parseSubmission, withScenes } from "../publish/server.js";

const PLAYGROUND = "https://play.example/manim/web/";
const REF = "r".repeat(20);
const submission = (changes = {}) => ({
  version: 1, ref: REF, title: "Updaters <b>", files: [{ name: "1_first.py", content: "a = 1" }, { name: "2_zweite_Übung.py", content: "b" }],
  ...changes,
});
const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));

let github, publisher, url, clock, logged;
const { error: consoleError } = console;
before(async () => {
  github = createMockGithub();
  const api = `http://127.0.0.1:${await listen(github.server)}`;
  // The service has to know its own address, so take a free port first.
  const probe = createMockGithub().server;
  const port = await listen(probe);
  await new Promise((resolve) => probe.close(resolve));
  url = `http://127.0.0.1:${port}/publish`;
  publisher = createPublisher({
    clientId: "mock-client", clientSecret: "mock-secret", publicUrl: url, playgroundUrl: PLAYGROUND,
    githubUrl: api, githubApi: api, now: () => clock,
    operator: { name: "Ada <L>", email: "ada@example.org", logDays: 14 },
  });
  await new Promise((resolve) => publisher.server.listen(port, "127.0.0.1", resolve));
  console.error = (...args) => logged.push(args.join(" "));
});
after(() => {
  console.error = consoleError;
  github.server.close();
  publisher.server.close();
});
beforeEach(() => {
  clock = (clock ?? 0) + 60 * 60_000; // also lets earlier submissions and counts expire
  logged = [];
  github.state.user = "mock-user";
});

const get = (address, headers = {}) => fetch(address, { redirect: "manual", headers });
function submit(data, { origin = new URL(PLAYGROUND).origin, raw } = {}) {
  const form = new FormData();
  form.set("collection", raw ?? JSON.stringify(data));
  return fetch(`${url}/`, { method: "POST", body: form, redirect: "manual", headers: origin ? { Origin: origin } : {} });
}
/** Submits and confirms; the address at GitHub, and the browser's cookie. */
async function start(data) {
  const submitted = await submit(data);
  assert.equal(submitted.status, 303, await submitted.clone().text());
  const cookie = submitted.headers.get("set-cookie").split(";")[0];
  const page = new URL(submitted.headers.get("location"), url).href;
  const confirmed = await fetch(page, { method: "POST", redirect: "manual", headers: { Origin: new URL(url).origin, Cookie: cookie } });
  assert.equal(confirmed.status, 303);
  return { page, cookie, authorize: confirmed.headers.get("location") };
}
/** The address GitHub sends the browser back to. */
async function approve(authorize, choice = "Approve") {
  const response = await get(authorize);
  if (response.status === 302) return response.headers.get("location");
  return (await response.text()).match(new RegExp(`href="([^"]+)">${choice}`))[1].replaceAll("&amp;", "&");
}
async function publish(data) {
  const { cookie, authorize } = await start(data);
  return get(await approve(authorize), { Cookie: cookie });
}
const problem = async (response, status, text) => {
  const body = await response.text();
  assert.equal(response.status, status, body);
  assert.match(body, text);
};
const result = (response) => new URLSearchParams(new URL(response.headers.get("location")).hash.slice(1));

test("publishes an unlisted gist, returns to the playground and keeps nothing", async () => {
  const revoked = github.state.revoked;
  const response = await publish(submission());
  assert.doesNotMatch(response.headers.get("location"), /gho_|ghr_/);
  assert.equal(response.status, 303);
  assert.ok(response.headers.get("location").startsWith(`${PLAYGROUND}published/#`));
  assert.equal(result(response).get("ref"), REF);
  const gist = github.state.gists.get(result(response).get("gist"));
  assert.equal(gist.public, false);
  assert.equal(gist.owner, "mock-user");
  assert.equal(gist.description, "Updaters <b>");
  assert.deepEqual(gist.history.at(-1).files, { "1_first.py": "a = 1", "2_zweite_Übung.py": "b" });
  assert.deepEqual(publisher.size(), { count: 0, bytes: 0 });
  assert.equal(result(response).get("owner"), "mock-user");
  assert.equal(github.state.revoked, revoked); // it expires; revoking would undo the approval
  assert.deepEqual(logged, []);
});

test("a token that would not expire is revoked", async () => {
  github.state.expiring = false;
  const { revoked } = github.state;
  assert.equal((await publish(submission())).status, 303);
  for (let i = 0; i < 100 && github.state.revoked === revoked; i++) await new Promise((resolve) => setTimeout(resolve, 10));
  github.state.expiring = true;
  assert.equal(github.state.revoked, revoked + 1);
});

test("with a remembered approval, only the confirmation page publishes", async () => {
  await publish(submission());
  assert.ok(github.state.approved.has("mock-user"));
  const { size } = github.state.gists;
  // What another site, or a shared scene on the playground's own origin, can do:
  // submit, but neither read where the confirmation is nor confirm it.
  const submitted = await submit(submission());
  assert.equal(submitted.headers.get("access-control-allow-origin"), null);
  const page = new URL(submitted.headers.get("location"), url);
  const Cookie = submitted.headers.get("set-cookie").split(";")[0];
  for (const origin of [new URL(PLAYGROUND).origin, "https://evil.example", "null"]) {
    await problem(await fetch(page, { method: "POST", headers: { Cookie, Origin: origin } }), 403, /confirm on this page/);
  }
  await problem(await fetch(page, { method: "POST", headers: { Cookie } }), 403, /confirm on this page/);
  assert.equal(github.state.gists.size, size);
});

test("an update replaces the last version's files and leaves the author's others", async () => {
  const id = result(await publish(submission())).get("gist");
  const gist = github.state.gists.get(id);
  gist.history.at(-1).files["pyproject.toml"] = "[tool]";
  const response = await publish(submission({
    gist: id, title: "New title", previous: ["1_first.py", "2_zweite_Übung.py"], files: [{ name: "1_first.py", content: "a = 2" }],
  }));
  assert.equal(result(response).get("gist"), id);
  assert.equal(gist.description, "New title");
  assert.deepEqual(gist.history.at(-1).files, { "1_first.py": "a = 2", "pyproject.toml": "[tool]" });
});

test("an update works after the author deleted a file on GitHub", async () => {
  const id = result(await publish(submission())).get("gist");
  delete github.state.gists.get(id).history.at(-1).files["2_zweite_Übung.py"];
  const response = await publish(submission({ gist: id, previous: ["2_zweite_Übung.py"], files: [{ name: "1_first.py", content: "a = 3" }] }));
  assert.equal(result(response).get("gist"), id);
});

test("nobody can update someone else's gist", async () => {
  const id = result(await publish(submission())).get("gist");
  github.state.user = "somebody-else";
  await problem(await publish(submission({ gist: id })), 404, /another GitHub account/);
  assert.equal(github.state.gists.get(id).history.length, 1);
});

test("the confirmation shows what would be published, as text", async () => {
  const submitted = await submit(submission());
  const page = await get(new URL(submitted.headers.get("location"), url), { Cookie: submitted.headers.get("set-cookie").split(";")[0] });
  const html = await page.text();
  assert.match(html, /Updaters &#60;b&#62;/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(html, /2_zweite_Übung\.py/);
  assert.match(page.headers.get("content-security-policy"), /default-src 'none'.*form-action 'self' http:\/\/127\.0\.0\.1:\d+ https:\/\/play\.example;.*frame-ancestors 'none'/);
});

test("the data protection statement is there before and while publishing", async () => {
  const statement = await get(`${url}/privacy`);
  const html = await statement.text();
  assert.equal(statement.status, 200);
  assert.match(html, /Ada &#60;L&#62;, <a href="mailto:ada@example\.org">/);
  assert.match(html, /at most 14 days/);
  assert.equal(statement.headers.get("set-cookie"), null);
  const submitted = await submit(submission());
  const page = await get(new URL(submitted.headers.get("location"), url), { Cookie: submitted.headers.get("set-cookie").split(";")[0] });
  assert.match(await page.text(), /href="\/publish\/privacy"/);
});

test("other sites can neither submit nor confirm", async () => {
  await problem(await submit(submission(), { origin: "https://evil.example" }), 403, /only be published from the playground/);
  await problem(await submit(submission(), { origin: null }), 403, /only be published from the playground/);
  const submitted = await submit(submission());
  const page = new URL(submitted.headers.get("location"), url);
  const Cookie = submitted.headers.get("set-cookie").split(";")[0];
  await problem(await fetch(page, { method: "POST", headers: { Cookie, Origin: "https://evil.example" } }), 403, /confirm on this page/);
});

test("only the browser that submitted can go on, once, with the right state", async () => {
  const { page, cookie, authorize } = await start(submission());
  await problem(await get(page), 410, /expired/);
  await problem(await get(page, { Cookie: `${cookie}x` }), 410, /expired/);
  const back = await approve(authorize);
  await problem(await get(back), 410, /expired/);
  const forged = new URL(back);
  forged.searchParams.set("state", `${forged.searchParams.get("state").split(".")[0]}.guess`);
  await problem(await get(forged, { Cookie: cookie }), 400, /does not belong/);
  assert.equal((await get(back, { Cookie: cookie })).status, 303);
  await problem(await get(back, { Cookie: cookie }), 410, /expired/);
});

test("a submission is forgotten after ten minutes, or when permission is refused", async () => {
  const { page, cookie } = await start(submission());
  clock += 11 * 60_000;
  await problem(await get(page, { Cookie: cookie }), 410, /expired/);
  assert.equal(publisher.size().count, 0);
  const gists = github.state.gists.size;
  github.state.approved.clear();
  const second = await start(submission());
  await problem(await get(await approve(second.authorize, "Cancel"), { Cookie: second.cookie }), 400, /did not give permission/);
  assert.equal(github.state.gists.size, gists);
  assert.equal(publisher.size().bytes, 0);
});

test("submissions are checked", async () => {
  const file = (name, content = "x") => ({ files: [{ name, content }] });
  for (const changes of [
    { version: 2 }, { ref: "short" }, { ref: `${REF}&x` }, { title: " " }, { title: "a\nb" }, { gist: "../user" }, { files: [] },
    file("../a.py"), file("a.txt"), file(".py"), file("a.py", " \n"), file("a.py", 1),
    { files: [file("a.py").files[0], file("a.py").files[0]] }, { previous: ["pyproject.toml"] }, { files: Array(102).fill({}) },
    { files: [{ name: "a.py", content: "x", title: "a\nb" }] }, { files: [{ name: "a.py", content: "x", scene: "A; B" }] },
    { files: [{ name: "README.md", content: "x" }] },
  ]) assert.throws(() => parseSubmission(JSON.stringify(submission(changes))), /unexpected/, JSON.stringify(changes));
  await problem(await submit(null, { raw: "{" }), 400, /unexpected/);
  await problem(await submit(submission(file("a.py", "x".repeat(600_000)))), 413, /too large/);
  assert.equal(publisher.size().count, 0);
});

test("a network can't submit without end", async () => {
  for (let i = 0; i < 60; i++) assert.equal((await submit(submission())).status, 303);
  await problem(await submit(submission()), 429, /Too many/);
});

test("the gist's body", () => {
  const parsed = parseSubmission(JSON.stringify(submission({ gist: "abcde", previous: ["old.py", "1_first.py"] })));
  const current = { "old.py": {}, "1_first.py": {} };
  assert.deepEqual(gistBody(parsed, current).files["old.py"], null);
  assert.equal("old.py" in gistBody(parsed).files, false); // already gone there
  assert.equal("pyproject.toml" in gistBody(parsed, current).files, false);
  assert.deepEqual(gistBody(parsed).files["1_first.py"], { content: "a = 1" });
  assert.equal("public" in gistBody(parsed), false);
});

/** What the playground reads from a gist with this pyproject.toml. */
const read = (toml, names = ["1_a.py"]) => fetchGist("abcde", async () => Response.json({ files: Object.fromEntries(
  [["pyproject.toml", toml], ...names.map((name) => [name, "x"])].map(([filename, content]) => [filename, { filename, content }])) }));

test("titles and chosen classes come back as they were, whatever is in them", async () => {
  const titles = ['Say "hi" \\ to $\\frac{1}{2}$', "'''", "# = [x]", "Übung 😀 ]", "x\u2028y"];
  const files = titles.map((title, i) => ({ name: `${i + 1}_ü .py`, title, scene: i % 2 ? "Größe" : undefined }));
  const { files: found } = await read(withScenes("", files), files.map((file) => file.name));
  assert.deepEqual(found.map((file) => file.title), titles.map((title) => title.replace("\u2028", " ")));
  assert.deepEqual(found.map((file) => file.scene), ["", "Größe", "", "Größe", ""]);
});

test("the author's own pyproject.toml stays as it is around our lines", async () => {
  const own = '# mine\n[tool.manim-playground]\nfeedback-url = "https://example.org/x" # keep\n';
  const first = withScenes(own, [{ name: "1_a.py", title: "One" }]);
  assert.ok(first.startsWith(own));
  const edited = `${first}\n[tool.other]\nx = 1\n`;
  const second = withScenes(edited, [{ name: "1_a.py", title: "Two" }]);
  const gist = await read(second);
  assert.equal(gist.files[0].title, "Two");
  assert.equal(gist.feedback.href, "https://example.org/x");
  assert.doesNotMatch(second, /One/);
  assert.match(second, /# mine[^]*# keep[^]*\[tool\.other\]\nx = 1/);
  assert.equal(withScenes(second, [{ name: "1_a.py", title: "Two" }]), second);
  assert.equal(withScenes(first, [{ name: "1_a.py" }]).trim(), own.trim());
  assert.equal(withScenes(withScenes("", [{ name: "1_a.py", title: "One" }]), []), "");
  // Titles written by hand win: a second table would break the file.
  const byHand = '[tool.manim-playground.scenes]\n"1_a.py" = { title = "Mine" }\n';
  assert.equal(withScenes(byHand, [{ name: "1_a.py", title: "One" }]), byHand);
});

test("bad settings are ignored, not fatal", async () => {
  for (const toml of ["[", "tool = 1", "[tool.manim-playground]\nscenes = 3", '[tool.manim-playground.scenes]\n"1_a.py" = "x"',
    '[tool.manim-playground.scenes]\n"1_a.py" = { title = 3, scene = "a b" }']) {
    const { files: [file] } = await read(toml);
    assert.deepEqual([file.title, file.scene], ["", ""], toml);
  }
});

test("publishing sends titles; an update drops them again without touching the rest", async () => {
  const titled = submission({ files: [{ name: "1_a.py", content: "x", title: "My title" }] });
  const id = result(await publish(titled)).get("gist");
  const gist = github.state.gists.get(id);
  assert.match(gist.history.at(-1).files["pyproject.toml"], /"1_a\.py" = \{ title = "My title" \}/);
  await publish(submission({ gist: id, previous: ["1_a.py"], files: [{ name: "1_b.py", content: "x" }] }));
  assert.deepEqual(Object.keys(gist.history.at(-1).files), ["1_b.py"]);
});
