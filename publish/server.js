// Publishes a collection from the playground as a gist of the person who
// clicked Publish. The static site can't do that alone: GitHub gives out a
// token only against the app's secret, and not to scripts on other sites.
//
//   POST {base}/              the playground's form, in a new tab
//   GET  {base}/confirm/{id}  "Publish … to your GitHub account?"
//   POST {base}/confirm/{id}  to GitHub, to sign in and approve
//   GET  {base}/callback      back from GitHub: create or update the gist,
//                             forget the token, on to the playground's page
//   GET  {base}/privacy       the data protection statement
//
// Nothing is stored: a submission waits in memory until it is published, for
// at most TTL. No request, code or token is ever logged. Needs only Node.
//
// PRIVACY below tells people all of this. Whoever changes what the service does
// with their data has to change the statement and its date too.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const TTL = 10 * 60_000;
const MAX_BODY = 512 * 1024;
const MAX_PENDING_BYTES = 32 * 1024 * 1024;
const MAX_FILES = 101; // 100 scenes and a description
// Submissions per address and TTL. A whole classroom can share one address.
const MAX_PER_IP = 60;

const secret = () => randomBytes(24).toString("base64url");
const sha256 = (text) => createHash("sha256").update(text).digest();
const same = (a, b) => timingSafeEqual(sha256(a), sha256(b));
const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A problem to show to the person: message and HTTP status. */
class Problem extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/** The submission as the playground sends it, or a Problem. Trust nothing in it. */
export function parseSubmission(text) {
  const bad = (what) => new Problem(`The playground sent something unexpected (${what}). Please try again from there.`);
  let data;
  try {
    data = JSON.parse(text);
  } catch { throw bad("not JSON"); }
  if (data?.version !== 1) throw bad("version");
  const { ref, title, gist = null, previous = [], files } = data;
  // Scenes, and README.md for the description.
  const isName = (name) => typeof name === "string" && name.length <= 120
    && (name === "README.md" || /^[\p{L}\p{N}_][\p{L}\p{N}_ .-]*\.py$/u.test(name));
  if (typeof ref !== "string" || !/^[\w-]{16,64}$/.test(ref)) throw bad("reference");
  if (gist !== null && (typeof gist !== "string" || !/^[0-9a-f]{5,64}$/.test(gist))) throw bad("gist");
  if (!Array.isArray(files) || !files.length || files.length > MAX_FILES) throw bad("number of files");
  const isLine = (text) => typeof text === "string" && text.trim() && text.length <= 200 && !/\p{Cc}/u.test(text) && text.isWellFormed();
  for (const file of files) {
    if (!isName(file?.name)) throw bad("file name");
    if (file.title !== undefined && !isLine(file.title)) throw bad(`title of ${file.name}`);
    if (file.scene !== undefined && !(isLine(file.scene) && /^[_\p{ID_Start}][_\p{ID_Continue}]*$/u.test(file.scene))) {
      throw bad(`scene of ${file.name}`);
    }
    // GitHub refuses blank files.
    if (typeof file.content !== "string" || !file.content.trim()) throw bad(`${file.name} is empty`);
  }
  if (!isLine(title)) throw bad("title");
  const names = files.map((file) => file.name);
  if (new Set(names).size !== names.length) throw bad("two files with one name");
  if (!names.some((name) => name.endsWith(".py"))) throw bad("no scenes");
  if (!Array.isArray(previous) || previous.length > MAX_FILES || !previous.every(isName)) throw bad("previous files");
  return { ref, title: title.trim(), gist, previous, files: files.map(({ name, content, title, scene }) => ({ name, content, title, scene })) };
}

const SETTINGS = "pyproject.toml";
const BLOCK_START = "# Written by Manim Playground. Publishing again replaces these lines.";
const BLOCK_END = "# End of the lines written by Manim Playground.";

/**
 * pyproject.toml with the scenes' titles and chosen classes. The author may
 * have written the rest of the file: only touch the block between the markers.
 */
export function withScenes(text, files) {
  const from = text.indexOf(BLOCK_START);
  const to = text.indexOf(BLOCK_END, from);
  const rest = from >= 0 && to >= 0 ? text.slice(0, from).trimEnd() + "\n" + text.slice(to + BLOCK_END.length).trimStart() : text;
  const lines = files.filter(({ title, scene }) => title || scene).map(({ name, title, scene }) => {
    // JSON's strings are TOML's too, without control characters (parseSubmission).
    const values = Object.entries({ title, scene }).filter(([, value]) => value).map(([key, value]) => `${key} = ${JSON.stringify(value)}`);
    return `${JSON.stringify(name)} = { ${values.join(", ")} }`;
  });
  // A second table of the same name would make the whole file invalid.
  if (!lines.length || /^\s*(?:\[\s*tool\s*\.\s*"?manim-playground"?\s*\.\s*scenes\b|scenes\s*[.=])/m.test(rest)) return rest.trim() && rest;
  return [...rest.trim() ? [rest.trimEnd(), ""] : [], BLOCK_START, "[tool.manim-playground.scenes]", ...lines, BLOCK_END, ""].join("\n");
}

/**
 * The gist's body for GitHub's API. An update (`current`: the gist's files now)
 * deletes only files the last version from here had.
 */
export function gistBody({ title, gist, previous, files }, current = {}) {
  const entries = Object.fromEntries(files.map(({ name, content }) => [name, { content }]));
  const settings = current[SETTINGS];
  if (!settings?.truncated) {
    const before = settings?.content ?? "";
    const after = withScenes(before, files);
    if (after) entries[SETTINGS] = { content: after };
    else if (settings) entries[SETTINGS] = null;
  }
  if (!gist) return { description: title, public: false, files: entries };
  // GitHub refuses to delete a file the author already deleted there.
  for (const name of previous) if (name in current) entries[name] ??= null;
  return { description: title, files: entries };
}

const STYLE = `
:root { color-scheme: light dark; --page: #f1ece6; --surface: #fffcf8; --line: #ded5cb; --text: #343434; --dim: #655f60; --run: #81b29a; }
@media (prefers-color-scheme: dark) { :root { --page: #242020; --surface: #302b29; --line: #504540; --text: #f4ece2; --dim: #c7b8ad; } }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px; background: var(--page); color: var(--text); font: 15px/1.5 system-ui, sans-serif; }
main { width: min(100%, 460px); padding: 24px; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; overflow-wrap: anywhere; }
h1 { margin: 0 0 12px; font-size: 19px; line-height: 1.3; }
h2 { margin: 22px 0 6px; font-size: 16px; }
p, ul, form { margin: 0 0 14px; } p:last-child { margin: 0; } ul { padding-left: 24px; } li { margin: 0 0 8px; }
.files li { margin: 0; } .files { padding-left: 24px; max-height: 40vh; overflow: auto; }
.dim { color: var(--dim); font-size: 13px; }
button { font: inherit; font-weight: 700; padding: 9px 16px; border: 0; border-radius: 7px; background: var(--run); color: #142a1f; cursor: pointer; }
a { color: inherit; } :focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }`;

/** What people should know before they publish: short, complete, and true. */
const PRIVACY = ({ name, email, logDays }) => `
  <p>This service saves a collection from the Manim Playground as a gist in your GitHub account.
    It uses your data only for that and to protect itself, and forgets it soon afterwards.</p>
  <h2>What it uses, and for how long</h2>
  <ul>
    <li><strong>Your collection</strong> (title, description, scene names and code): kept in memory until it is
      sent to GitHub. If you don’t finish publishing, it is deleted after about ten minutes.</li>
    <li><strong>Access to your GitHub account:</strong> GitHub gives this service a key that expires after eight
      hours. It uses the key once, to save this gist, and forgets it right away, along with the code for renewing it. It
      never sees your password and doesn’t store who you are. GitHub remembers that you approved the service, so that it
      needn’t ask every time. You can <a href="https://github.com/settings/applications">withdraw that on GitHub</a>
      whenever you like.</li>
    <li><strong>Your IP address:</strong> kept in memory for about ten minutes, to limit how much one network can send.</li>
    <li><strong>One cookie:</strong> makes sure that only your browser can continue your request. It expires after ten
      minutes. There is no tracking and no statistics.</li>
    <li><strong>Error log:</strong> if a request fails, the web server may note its time, your IP address and the
      page you asked for. These notes are deleted after at most ${logDays} days.</li>
  </ul>
  <h2>Who else gets it</h2>
  <p>Only GitHub, a company in the USA, because you ask to publish there. The gist is then stored in your account, under
    <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub’s privacy
    statement</a>. Anyone with the link can read it, so leave out personal data you don’t want to share. You can change
    or delete the gist on GitHub at any time.</p>
  <h2>Your rights</h2>
  <p>You can ask what data about you is processed here, have it corrected, deleted, restricted or handed to you, and
    object to its use. Since almost nothing is kept, there is usually nothing left to look up. You can also complain to
    a data protection authority, in Austria the <a href="https://www.dsb.gv.at/">Datenschutzbehörde</a>.</p>
  <p>You don’t have to give any of this data, but publishing doesn’t work without it. The legal basis is doing what you
    asked for (Art. 6(1)(b) GDPR), and for the IP address and error log the interest in keeping the service safe and
    working (Art. 6(1)(f) GDPR).</p>
  <h2>Who is responsible</h2>
  <p>${escape(name)}, <a href="mailto:${escape(email)}">${escape(email)}</a></p>
  <p class="dim">Last changed on 24 December 2026.</p>`;
const STYLE_HASH = `'sha256-${sha256(STYLE).toString("base64")}'`;

export function createPublisher({
  clientId, clientSecret, publicUrl, playgroundUrl,
  githubUrl = "https://github.com", githubApi = "https://api.github.com", gistUrl = "https://gist.github.com",
  authorizeUrl = `${githubUrl}/login/oauth/authorize`,
  operator, // { name, email, logDays } for the data protection statement
  now = Date.now,
}) {
  const site = new URL(publicUrl);
  const base = site.pathname.replace(/\/$/, "");
  const playground = new URL(playgroundUrl.replace(/\/?$/, "/"));
  const callback = `${site.origin}${base}/callback`;
  const secure = site.protocol === "https:";
  const pending = new Map(); // id → { submission, bytes, browser, state?, verifier?, expires }
  const visits = new Map(); // address → { count, expires }
  let pendingBytes = 0;

  function forget(id) {
    pendingBytes -= pending.get(id)?.bytes ?? 0;
    pending.delete(id);
  }
  function expire() {
    for (const [id, { expires }] of pending) if (expires <= now()) forget(id);
    for (const [address, { expires }] of visits) if (expires <= now()) visits.delete(address);
  }

  function send(response, status, title, body, headers = {}) {
    response.writeHead(status, {
      "Content-Type": "text/html; charset=utf-8",
      // Chrome applies form-action to every redirect after the form: to GitHub
      // and, if that has nothing to ask, back here and on to the playground.
      "Content-Security-Policy": `default-src 'none'; style-src ${STYLE_HASH}; form-action 'self' ${new URL(authorizeUrl).origin} ${playground.origin}; `
        + "base-uri 'none'; frame-ancestors 'none'",
      ...headers,
    });
    response.end(`<!doctype html><html lang="en"><meta charset="utf-8">`
      + `<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title>`
      + `<style>${STYLE}</style><main><h1>${escape(title)}</h1>${body}</main></html>`);
  }
  function redirect(response, location, headers = {}) {
    response.writeHead(303, { Location: location, ...headers });
    response.end();
  }
  const cookie = (id, value, age) =>
    `publish_${id}=${value}; Path=${base || "/"}; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? "; Secure" : ""}`;

  /** A waiting submission, only for the browser that sent it. */
  function find(request, id) {
    const found = pending.get(id);
    const sent = (request.headers.cookie ?? "").split("; ").find((c) => c.startsWith(`publish_${id}=`));
    if (!found || !sent || !same(sent.slice(sent.indexOf("=") + 1), found.browser)) {
      throw new Problem("This request has expired. Go back to the playground and press Publish again.", 410);
    }
    return found;
  }

  async function submit(request, response) {
    // Only the playground may start this, not any page someone is lured to.
    if (request.headers.origin !== playground.origin) {
      throw new Problem("Collections can only be published from the playground.", 403);
    }
    const address = request.headers["x-real-ip"] ?? request.socket.remoteAddress;
    const visit = visits.get(address) ?? { count: 0, expires: now() + TTL };
    visits.set(address, visit);
    if (++visit.count > MAX_PER_IP) throw new Problem("Too many requests from your network. Try again in 10 minutes.", 429);

    const body = await readBody(request);
    let text;
    try {
      const form = await new Response(body, { headers: { "Content-Type": request.headers["content-type"] ?? "" } }).formData();
      text = form.get("collection");
    } catch { /* reported by parseSubmission */ }
    const submission = parseSubmission(text);
    if (pendingBytes + body.length > MAX_PENDING_BYTES) {
      throw new Problem("Too many people are publishing right now. Try again in a few minutes.", 503);
    }
    const id = secret();
    const browser = secret();
    pending.set(id, { submission, bytes: body.length, browser, expires: now() + TTL });
    pendingBytes += body.length;
    redirect(response, `${base}/confirm/${id}`, { "Set-Cookie": cookie(id, browser, TTL / 1000) });
  }

  // GitHub doesn't show what will be published, and doesn't ask again while it
  // remembers an approval. So this page is the only thing that keeps a click
  // elsewhere from publishing in someone's name: other sites can't press its
  // button (authorize), read its address, or show it in a frame (send).
  function confirm(request, response, id) {
    const { submission: { title, files, gist } } = find(request, id);
    const scenes = files.filter(({ name }) => name.endsWith(".py")).length;
    const count = (scenes === 1 ? "1 scene" : `${scenes} scenes`) + (scenes < files.length ? " and a description" : "");
    send(response, 200, `${gist ? "Update" : "Publish"} “${title}”?`, `
      <p>${count}, ${gist ? `replacing the last version in <a href="${escape(gistUrl)}/${gist}">your gist</a>`
        : "as a new gist in your GitHub account"}:</p>
      <ul class="files">${files.map(({ name, title }) => `<li>${title ? `${escape(title)} <span class="dim">${escape(name)}</span>` : escape(name)}</li>`).join("")}</ul>
      <p class="dim">${gist ? "Everyone with the link will see the new version. GitHub keeps the old ones in the gist’s history."
        : "It is unlisted, but anyone with the link can read it. You can delete it on GitHub at any time."}</p>
      <form method="post"><button>Continue with GitHub</button></form>
      <p class="dim">GitHub’s permission covers all your gists. This service only writes this one, then forgets
        its access. It keeps no copy. <a href="${base}/privacy" target="_blank">Data protection</a></p>`);
  }

  function authorize(request, response, id) {
    if (request.headers.origin !== site.origin) throw new Problem("Please confirm on this page.", 403);
    const entry = find(request, id);
    entry.state = secret();
    entry.verifier = secret() + secret();
    const url = new URL(authorizeUrl);
    url.search = new URLSearchParams({
      client_id: clientId, redirect_uri: callback, scope: "gist offline_access", state: `${id}.${entry.state}`,
      code_challenge: sha256(entry.verifier).toString("base64url"), code_challenge_method: "S256",
    });
    redirect(response, url.href);
  }

  async function github(url, options, failed) {
    try {
      return await fetch(url, { ...options, signal: AbortSignal.timeout(20_000), headers: {
        Accept: "application/json", "Content-Type": "application/json", "User-Agent": "manim-playground-publish",
        ...options.headers,
      } });
    } catch {
      throw new Problem(`GitHub did not answer. ${failed}`, 502);
    }
  }

  async function finish(request, response, query) {
    const [id, state = ""] = (query.get("state") ?? "").split(".");
    const { submission, verifier, state: expected } = find(request, id);
    if (!expected || !same(state, expected)) throw new Problem("This sign-in does not belong to your request.", 400);
    forget(id); // each approval counts once
    response.setHeader("Set-Cookie", cookie(id, "", 0));
    const again = "Nothing was published. Go back to the playground and try again.";
    if (query.get("error") === "access_denied") throw new Problem("You did not give permission, so nothing was published.");
    if (!query.get("code")) throw new Problem(`GitHub could not sign you in. ${again}`, 502);

    const signIn = await github(`${githubUrl}/login/oauth/access_token`, {
      method: "POST",
      body: JSON.stringify({
        client_id: clientId, client_secret: clientSecret, code: query.get("code"), redirect_uri: callback, code_verifier: verifier,
      }),
    }, again);
    const { access_token: token, expires_in: expires } = await signIn.json().catch(() => ({}));
    if (!token) throw new Problem(`GitHub could not sign you in. ${again}`, 502);
    const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" };
    try {
      let current;
      if (submission.gist) {
        const found = await github(`${githubApi}/gists/${submission.gist}`, { headers }, again);
        if (found.ok) current = (await found.json()).files;
        else if (found.status !== 404) throw new Problem(`GitHub could not show the gist (HTTP ${found.status}). ${again}`, 502);
      }
      const saved = await github(`${githubApi}/gists${submission.gist ? `/${submission.gist}` : ""}`, {
        method: submission.gist ? "PATCH" : "POST",
        headers,
        body: JSON.stringify(gistBody(submission, current)),
      }, "The gist may not have been saved: check your gists on GitHub before trying again.");
      if (submission.gist && saved.status === 404) {
        throw new Problem("This gist was deleted, or belongs to another GitHub account. To make a new one, choose "
          + "“Publish as a new gist” in the playground.", 404);
      }
      if (!saved.ok) throw new Problem(`GitHub refused the gist (HTTP ${saved.status}). ${again}`, 502);
      const gist = await saved.json();
      redirect(response, new URL(`published/#${new URLSearchParams({
        gist: gist.id, ref: submission.ref, owner: gist.owner?.login ?? "",
      })}`, playground).href);
    } finally {
      // Nobody has the token after this, and it expires within hours (that is what
      // offline_access asks for; the refresh token isn't even read). Revoking it
      // would make GitHub forget the approval too, and ask again every time. But
      // never leave one behind that doesn't expire.
      if (!(expires > 0 && expires <= 24 * 3600)) await fetch(`${githubApi}/applications/${clientId}/token`, {
        method: "DELETE",
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
          Accept: "application/vnd.github+json", "Content-Type": "application/json", "User-Agent": "manim-playground-publish",
        },
        body: JSON.stringify({ access_token: token }),
      }).then((revoked) => {
        if (!revoked.ok) console.error(`could not revoke a token: HTTP ${revoked.status}`);
      }, () => console.error("could not revoke a token: no answer"));
    }
  }

  async function handle(request, response) {
    expire();
    for (const [name, value] of Object.entries({
      "Cache-Control": "no-store", "Referrer-Policy": "same-origin", "X-Content-Type-Options": "nosniff",
    })) response.setHeader(name, value);
    if (request.url === "/health") return response.end("ok\n"); // for the container, at any PUBLIC_URL
    try {
      const url = new URL(request.url, site.origin);
      if (base && !`${url.pathname}/`.startsWith(`${base}/`)) throw new Problem("There is no such page.", 404);
      const path = url.pathname.slice(base.length) || "/";
      const route = `${request.method} ${path.replace(/^\/confirm\/[\w-]+$/, "/confirm")}`;
      const id = path.split("/")[2];
      if (route === "POST /") await submit(request, response);
      else if (route === "GET /confirm") confirm(request, response, id);
      else if (route === "POST /confirm") authorize(request, response, id);
      else if (route === "GET /callback") await finish(request, response, url.searchParams);
      else if (route === "GET /privacy") send(response, 200, "Data protection", PRIVACY(operator));
      else if (route === "GET /") redirect(response, playground.href);
      else throw new Problem("There is no such page.", 404);
    } catch (error) {
      if (!(error instanceof Problem)) console.error(error.stack); // our bug: stack only, no request data
      if (response.headersSent) return response.destroy();
      const message = error instanceof Problem ? error.message : "Something went wrong here. Nothing is stored; please try again.";
      send(response, error.status ?? 500, "Not published", `<p>${escape(message)}</p>
        <p class="dim">Your collection is still in the playground. You can close this tab.</p>`,
      error.status === 413 ? { Connection: "close" } : {});
    }
  }

  const server = createServer(handle);
  server.requestTimeout = 30_000;
  const timer = setInterval(expire, 60_000);
  timer.unref();
  return { server, callback, size: () => ({ count: pending.size, bytes: pendingBytes }) };
}

async function readBody(request) {
  const tooLarge = () => new Problem("This collection is too large to publish (over 500 kB).", 413);
  if (Number(request.headers["content-length"]) > MAX_BODY) throw tooLarge();
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw tooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { env } = process;
  const missing = ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "PUBLIC_URL", "PLAYGROUND_URL",
    "CONTACT_NAME", "CONTACT_EMAIL"].filter((name) => !env[name]);
  if (missing.length) {
    console.error(`error: set ${missing.join(", ")} (see README.md, "Publish service").`);
    process.exit(1);
  }
  for (const name of ["PUBLIC_URL", "PLAYGROUND_URL"]) {
    if (!/^https?:$/.test(URL.parse(env[name])?.protocol)) {
      console.error(`error: ${name} is not a web address: ${env[name]}`);
      process.exit(1);
    }
  }
  const { server, callback } = createPublisher({
    clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET,
    publicUrl: env.PUBLIC_URL, playgroundUrl: env.PLAYGROUND_URL,
    githubUrl: env.GITHUB_URL, githubApi: env.GITHUB_API,
    operator: { name: env.CONTACT_NAME, email: env.CONTACT_EMAIL, logDays: Number(env.LOG_DAYS || 60) },
  });
  const port = Number(env.PORT ?? 8787);
  server.listen(port, env.HOST ?? "127.0.0.1", () => console.log(
    `publish service on port ${port}\n  for the playground at ${env.PLAYGROUND_URL}\n  GitHub callback URL: ${callback}`));
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));
}
