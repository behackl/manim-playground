import { parse } from "smol-toml";

// Scenes from GitHub: gists and files in repositories. Both pages take their
// address in the hash, which never reaches our server:
//
//   gist/#{id}[@{revision}][/{file}]               a gist (api.github.com: 60 requests an hour per IP)
//   gh/#{owner}/{repo}/{ref}/{path}   a file (raw.githubusercontent.com: no API limit)
//
// Pasted GitHub URLs work too (parseGithubUrl), so the gallery's "Open from
// GitHub" can take what people copy from the address bar.

const GIST_ID = /^[0-9a-f]{5,64}$/i;
const REVISION = /^[0-9a-f]{40}$/i;
const NAME = /^[\w.-]+$/;
const CLASS = /^[_\p{ID_Start}][_\p{ID_Continue}]*$/u;
// Only scripts/dev-publish.js points this elsewhere, at its mock.
const GITHUB_API = import.meta.env?.VITE_GITHUB_API ?? "https://api.github.com";

/** `{ kind: "gist", id, file }` from a gist page's hash, or an error. */
export function parseGistHash(hash) {
  return parseAddress(hash, gistAddress);
}

function parseAddress(hash, address) {
  const [path, query] = hash.replace(/^#\/?/, "").split("?", 2);
  let parts;
  try {
    parts = decodeURIComponent(path).split("/");
  } catch {
    return { error: "The address is not correctly encoded." };
  }
  const parsed = address(parts);
  const scene = new URLSearchParams(query).get("scene");
  if (scene) {
    if (!CLASS.test(scene)) return { error: "Invalid scene class name." };
    parsed.scene = scene;
  }
  return parsed;
}

function gistAddress(parts) {
  const [id, revision, ...extra] = parts.shift().split("@");
  if (!id) return { error: "No gist given. The address should end in #{gist id}." };
  if (!GIST_ID.test(id)) return { error: `“${id}” is not a gist id.` };
  if (extra.length || (revision !== undefined && !REVISION.test(revision))) {
    return { error: "A gist revision must be the full 40-character commit ID." };
  }
  const source = { kind: "gist", id, file: parts.join("/") || null };
  if (revision) source.revision = revision.toLowerCase();
  return source;
}

/** `{ kind: "gh", owner, repo, ref, path }` from a gh page's hash, or an error. */
export function parseGhHash(hash) {
  return parseAddress(hash, repoAddress);
}

function repoAddress([owner, repo, ref, ...path]) {
  if (!owner || !repo || !ref || !path.length || !path.at(-1)) {
    return { error: "The address should end in #{owner}/{repo}/{branch or tag}/{path to a .py file}." };
  }
  if (!NAME.test(owner) || !NAME.test(repo)) return { error: `“${owner}/${repo}” is not a repository.` };
  return { kind: "gh", owner, repo, ref, path: path.join("/") };
}

/**
 * A GitHub URL as people copy it, as a source; null if it isn't one.
 * Gists: gist.github.com/{owner}/{id}, its raw URLs, or a bare id. Files:
 * github.com/{owner}/{repo}/blob/{ref}/{path} and raw.githubusercontent.com.
 * A ref with slashes (a branch like feature/x) can't be told from the path in
 * a blob URL; the first segment is taken as the ref.
 */
export function parseGithubUrl(text) {
  const input = text.trim();
  if (GIST_ID.test(input) && input.length >= 20) return { kind: "gist", id: input, file: null };
  let url;
  try {
    url = new URL(/^https?:\/\//.test(input) ? input : `https://${input}`);
  } catch {
    return null;
  }
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const fileFromHash = () => {
    // gist.github.com/... #file-circles-py names the file in the gist's page.
    const match = url.hash.match(/^#file-(.+)$/);
    return match ? match[1] : null;
  };
  switch (url.hostname) {
    case "gist.github.com": {
      const id = parts.find((part) => GIST_ID.test(part) && part.length >= 20);
      if (!id) return null;
      const revision = parts[parts.indexOf(id) + 1];
      if (revision && !REVISION.test(revision)) return null;
      const source = { kind: "gist", id, file: null, fileHint: fileFromHash() };
      if (revision) source.revision = revision.toLowerCase();
      return source;
    }
    case "gist.githubusercontent.com": {
      // /{owner}/{id}/raw[/{revision}]/{file}
      const [, id, raw, ...rest] = parts;
      if (!id || !GIST_ID.test(id) || raw !== "raw") return null;
      const source = { kind: "gist", id, file: rest.at(-1) ?? null };
      if (rest.length === 2 && REVISION.test(rest[0])) source.revision = rest[0].toLowerCase();
      return source;
    }
    case "github.com":
    case "www.github.com": {
      const [owner, repo, blob, ref, ...path] = parts;
      if (!owner || !repo || !["blob", "raw"].includes(blob) || !ref || !path.length) return null;
      return { kind: "gh", owner, repo, ref, path: path.join("/") };
    }
    case "raw.githubusercontent.com": {
      let [owner, repo, ...rest] = parts;
      if (rest[0] === "refs" && ["heads", "tags"].includes(rest[1])) rest = rest.slice(2);
      const [ref, ...path] = rest;
      if (!owner || !repo || !ref || !path.length) return null;
      return { kind: "gh", owner, repo, ref, path: path.join("/") };
    }
    default:
      return null;
  }
}

/** The playground's address for a gist or a file (relative to the site's base). */
export function sourcePath(source) {
  const query = source.scene ? `?scene=${encodeURIComponent(source.scene)}` : "";
  const encode = (s) => s.split("/").map(encodeURIComponent).join("/");
  if (source.kind === "gist") {
    const pin = source.revision ? `@${source.revision}` : "";
    return `gist/#${source.id}${pin}${source.file ? `/${encode(source.file)}` : ""}${query}`;
  }
  return `gh/#${encode(`${source.owner}/${source.repo}/${source.ref}/${source.path}`)}${query}`;
}

/** Where the source lives on GitHub, for a link back; null for a scene in a link (links.js). */
export function sourceUrl(source) {
  if (source.kind === "link") return null;
  if (source.kind === "gist") {
    const anchor = source.file ? `#file-${source.file.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : "";
    const owner = source.owner ? `${source.owner}/` : "";
    const pin = source.revision ? `/${source.revision}` : "";
    return `https://gist.github.com/${owner}${source.id}${pin}${anchor}`;
  }
  return `https://github.com/${source.owner}/${source.repo}/blob/${source.ref}/${source.path}`;
}

/** Whose it is, for people; sourceLabel has the exact file and revision. */
export function sourceName(source) {
  return source.kind === "gist" && source.owner ? `@${source.owner}’s gist` : sourceLabel(source);
}

/** A short name for the source: "owner/repo: path" or "gist {id…}: file". */
export function sourceLabel(source) {
  if (source.kind === "link") return "a shared link";
  if (source.kind === "gist") {
    const revision = source.revision ? `@${source.revision.slice(0, 7)}` : "";
    return `gist ${source.id.slice(0, 7)}${revision}${source.file ? `: ${source.file}` : ""}`;
  }
  return `${source.owner}/${source.repo}: ${source.path}`;
}

export class FetchError extends Error {
  name = "FetchError";
}

// Big enough for any scene; keeps a mistaken link to a dataset from filling the editor.
const MAX_BYTES = 1_000_000;

// Optional metadata must never prevent a gist from opening. Don't make any
// extra requests for a config file or follow the author's link automatically.
function settings(file) {
  if (file?.truncated || !file?.content || file.content.length > 65536) return {};
  try {
    return parse(file.content).tool?.["manim-playground"] ?? {};
  } catch {
    return {};
  }
}
function feedbackUrl(value) {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password ? url : null;
}
/** A file's own title and class: scenes."1_circles.py" = { title = "…", scene = "…" } */
function sceneSettings(scenes, name) {
  const { title, scene } = (Object.hasOwn(scenes ?? {}, name) && scenes[name]) || {};
  return {
    title: typeof title === "string" ? title.trim().replace(/\s+/g, " ").slice(0, 200) : "",
    scene: typeof scene === "string" && CLASS.test(scene) ? scene : "",
  };
}

/**
 * A gist and its current revision, with the Python files in reading order.
 * Errors are FetchErrors with a message for people.
 */
export async function fetchGist(id, fetcher = fetch, { revision, file: requested } = {}) {
  const gist = await gistData(id, fetcher, revision, requested);
  const files = [];
  const { scenes, "feedback-url": feedback } = settings(gist.files?.["pyproject.toml"]);
  const readme = Object.values(gist.files ?? {}).find((file) => /^readme\.md$/i.test(file.filename));
  for (const file of Object.values(gist.files ?? {})) {
    if (!/\.py$/i.test(file.filename)) continue;
    let content = file.content;
    if (file.truncated || content == null) {
      // The API cuts files over about a megabyte; the raw URL has all of it.
      if (file.size > MAX_BYTES) throw new FetchError(`${file.filename} is too large (${file.size} bytes).`);
      content = await fetchText(file.raw_url, fetcher);
    }
    files.push({ name: file.filename, content, ...sceneSettings(scenes, file.filename) });
  }
  const order = new Intl.Collator("en", { numeric: true });
  files.sort((a, b) => order.compare(a.name, b.name));
  return {
    revision: gist.history?.[0]?.version ?? revision ?? null,
    owner: gist.owner?.login ?? null,
    description: gist.description || "",
    // Too long for the API to include whole is too long to show.
    readme: readme?.truncated ? "" : readme?.content?.trim() ?? "",
    feedback: feedbackUrl(feedback),
    files,
    url: gist.html_url,
  };
}

async function gistData(id, fetcher, revision, requested) {
  let response;
  try {
    response = await fetcher(`${GITHUB_API}/gists/${id}${revision ? `/${revision}` : ""}`, {
      headers: { Accept: "application/vnd.github+json" },
    });
  } catch {
    throw new FetchError("GitHub could not be reached. Are you offline?");
  }
  if (revision && (response.status === 404 || response.status === 422)) {
    // GitHub raw URLs often name a file blob rather than a gist commit.
    // Only resolve it to a snapshot if that exact file hash still matches.
    if (response.status === 422 && requested) {
      const latest = await gistData(id, fetcher);
      const raw = latest.files?.[requested]?.raw_url;
      if (raw?.includes(`/raw/${revision}/`) && latest.history?.[0]?.version) return latest;
    }
    throw new FetchError(`Revision ${revision} is unavailable for gist ${id}. Check the revision link on GitHub.`);
  }
  if (response.status === 404) {
    throw new FetchError(`There is no gist ${id}, or it was deleted.`);
  }
  if (response.status === 403 || response.status === 429) {
    const reset = Number(response.headers.get("x-ratelimit-reset"));
    const remaining = response.headers.get("x-ratelimit-remaining");
    if (remaining === "0" && reset) {
      const minutes = Math.max(1, Math.ceil((reset * 1000 - Date.now()) / 60000));
      throw new FetchError(
        `GitHub allows 60 gist requests an hour from your network, and they are used up. ` +
        `Try again in ${minutes} min, or open the gist on GitHub and copy the code.`);
    }
    throw new FetchError("GitHub refused the request (HTTP 403).");
  }
  if (!response.ok) throw new FetchError(`GitHub answered with HTTP ${response.status}.`);
  const gist = await response.json();
  if (revision && gist.history?.[0]?.version && gist.history[0].version !== revision) {
    throw new FetchError(`GitHub returned a different revision of gist ${id}.`);
  }
  return gist;
}

/** A file in a repository, as text. */
export async function fetchRepoFile({ owner, repo, ref, path }, fetcher = fetch) {
  const encode = (s) => s.split("/").map(encodeURIComponent).join("/");
  const url = `https://raw.githubusercontent.com/${encode(`${owner}/${repo}/${ref}/${path}`)}`;
  return fetchText(url, fetcher, () =>
    `${owner}/${repo} has no file ${path} at ${ref}, or the repository is private.`);
}

async function fetchText(url, fetcher, notFound = () => "The file was not found.") {
  let response;
  try {
    response = await fetcher(url);
  } catch {
    throw new FetchError("GitHub could not be reached. Are you offline?");
  }
  if (response.status === 404) throw new FetchError(notFound());
  if (!response.ok) throw new FetchError(`GitHub answered with HTTP ${response.status}.`);
  const size = Number(response.headers.get("content-length"));
  if (size > MAX_BYTES) throw new FetchError(`The file is too large (${size} bytes).`);
  const text = await response.text();
  if (text.length > MAX_BYTES) throw new FetchError(`The file is too large (${text.length} characters).`);
  return text;
}

/** The file to open in a gist: the one asked for, else the only one, else null (ask). */
export function chooseFile(files, wanted, hint) {
  if (wanted) return files.find((f) => f.name === wanted) ?? null;
  if (hint) {
    const byHint = files.find((f) => f.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") === hint);
    if (byHint) return byHint;
  }
  return files.length === 1 ? files[0] : null;
}
