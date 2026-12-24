// The parts of GitHub the publish service and the playground use, in memory:
// for the tests, and to click through publishing without a GitHub app.
//
//   node publish/mock-github.js     on port 8788 (PORT), signed in as "mock-user"
//
// As strict as GitHub where it matters: the app's secret, PKCE, codes that
// work once, tokens that can be revoked, gists only their owner may change.
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

export function createMockGithub({ clientId = "mock-client", clientSecret = "mock-secret", base = "" } = {}) {
  const state = { user: "mock-user", approved: new Set(), codes: new Map(), tokens: new Map(), gists: new Map(), revoked: 0, expiring: true };
  const hex = (bytes) => randomBytes(bytes).toString("hex");

  function gistJson(gist) {
    return {
      id: gist.id, description: gist.description, public: gist.public, owner: { login: gist.owner },
      html_url: `https://gist.github.com/${gist.owner}/${gist.id}`,
      history: gist.history.map(({ version }) => ({ version })).reverse(),
      files: Object.fromEntries(Object.entries(gist.history.at(-1).files)
        .map(([filename, content]) => [filename, { filename, content, size: content.length, truncated: false }])),
    };
  }
  /** GitHub's rules for a new version: null deletes, blank is refused. */
  function commit(gist, { description, files = {} }) {
    const next = { ...gist.history.at(-1)?.files };
    for (const [name, file] of Object.entries(files)) {
      if (file === null) {
        if (!(name in next)) return false;
        delete next[name];
      } else if (!file.content?.trim()) return false;
      else next[name] = file.content;
    }
    if (!Object.keys(next).length) return false;
    gist.description = description ?? gist.description;
    gist.history.push({ version: hex(20), files: next });
    return true;
  }

  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString();
    const url = new URL(request.url, "http://mock");
    const path = url.pathname.slice(base.length);
    const json = (status, data) => {
      response.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      response.end(data === null ? "" : JSON.stringify(data));
    };
    const user = state.tokens.get(request.headers.authorization?.replace(/^Bearer /, ""));
    const route = `${request.method} ${path}`;
    const query = url.searchParams;

    if (route === "GET /login/oauth/authorize") {
      if (query.get("client_id") !== clientId) return json(404, { message: "unknown app" });
      const back = new URL(query.get("redirect_uri"));
      back.searchParams.set("state", query.get("state"));
      const denied = new URL(back);
      denied.searchParams.set("error", "access_denied");
      const code = hex(10);
      state.codes.set(code, { user: state.user, challenge: query.get("code_challenge"), redirect: query.get("redirect_uri"),
        offline: query.get("scope").split(" ").includes("offline_access") });
      back.searchParams.set("code", code);
      // Like GitHub: no question while an approval is remembered.
      if (state.approved.has(state.user)) return response.writeHead(302, { Location: back.href }).end();
      const link = (href, text) => `<p><a href="${href.replaceAll("&", "&amp;")}">${text}</a></p>`;
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return response.end(`<!doctype html><title>Mock GitHub</title><body style="font: 16px system-ui; max-width: 40ch; margin: 15vh auto">
        <h1>Mock GitHub</h1><p>This stands in for GitHub during development. Manim Playground wants to: create gists.</p>
        ${link(back.href, `Approve as @${state.user}`)}${link(denied.href, "Cancel")}`);
    }
    if (route === "POST /login/oauth/access_token") {
      const sent = JSON.parse(body);
      const code = state.codes.get(sent.code);
      state.codes.delete(sent.code);
      const verified = code?.challenge === createHash("sha256").update(sent.code_verifier ?? "").digest("base64url");
      if (sent.client_id !== clientId || sent.client_secret !== clientSecret || !verified || code.redirect !== sent.redirect_uri) {
        return json(200, { error: "bad_verification_code" }); // GitHub answers 200
      }
      const token = `gho_${hex(18)}`;
      state.tokens.set(token, code.user);
      state.approved.add(code.user);
      return json(200, { access_token: token, scope: "gist", token_type: "bearer",
        ...code.offline && state.expiring && { expires_in: 28800, refresh_token: `ghr_${hex(18)}`, refresh_token_expires_in: 15897600 } });
    }
    if (route === `DELETE /applications/${clientId}/token`) {
      const basic = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
      if (request.headers.authorization !== basic) return json(401, {});
      const token = JSON.parse(body).access_token;
      const owner = state.tokens.get(token);
      if (state.tokens.delete(token)) state.revoked++;
      // Observed on GitHub, not documented: the last token takes the approval along.
      if (![...state.tokens.values()].includes(owner)) state.approved.delete(owner);
      return json(204, null);
    }
    if (route === "POST /gists") {
      if (!user) return json(401, { message: "Requires authentication" });
      const sent = JSON.parse(body);
      const gist = { id: hex(16), owner: user, public: !!sent.public, description: "", history: [] };
      if (!commit(gist, sent)) return json(422, { message: "Validation Failed" });
      state.gists.set(gist.id, gist);
      return json(201, gistJson(gist));
    }
    const [, id, revision] = path.match(/^\/gists\/([0-9a-f]+)(?:\/([0-9a-f]{40}))?$/) ?? [];
    const gist = state.gists.get(id);
    if (gist && request.method === "GET") {
      const end = revision ? gist.history.findIndex((h) => h.version === revision) + 1 : gist.history.length;
      return end ? json(200, gistJson({ ...gist, history: gist.history.slice(0, end) })) : json(404, {});
    }
    if (gist && request.method === "PATCH" && gist.owner === user) {
      return commit(gist, JSON.parse(body)) ? json(200, gistJson(gist)) : json(422, { message: "Validation Failed" });
    }
    return json(404, { message: "Not Found" });
  });
  return { server, state };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const port = Number(process.env.PORT ?? 8788);
  createMockGithub({ base: process.env.BASE ?? "" }).server
    .listen(port, "127.0.0.1", () => console.log(`mock GitHub on port ${port}`));
}
