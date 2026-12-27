import { reactive } from "vue";
import { UNTITLED, displayName } from "./scenes.js";

// Publishing a collection as a gist, on the playground's side. The service
// (publish/server.js) works in its own tab: it takes a submission and sends the
// browser to published/ with the gist's id. That page and the tab the user came
// from only share localStorage:
//
//   PUBLISHED   per collection, the gist it was published as
//   PUBLISHING  per submission under way, by its secret `ref`. A link to
//               published/ that doesn't carry one of these changes nothing.
const PUBLISHED = "manim.playground.published.v1";
const PUBLISHING = "manim.playground.publishing.v1";
const HOUR = 60 * 60_000;
// The service's limits, checked here first.
const MAX_SCENES = 100;
const MAX_BYTES = 480_000;

function read(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch { return {}; }
}
function write(key, value) {
  localStorage.setItem(key, JSON.stringify(value)); // callers handle full storage
}

/**
 * A gist's files. The scenes' names keep the reading order and say what is in
 * them: 2_follow_the_dot.py. The description is README.md, which GitHub shows too.
 * `title` and `scene` (the chosen class) go to pyproject.toml, if the code alone
 * would show readers something else. A scene published on its own (`single`) needs
 * no number.
 */
export function collectionFiles({ description, single }, scenes) {
  const readme = description?.trim() ? [{ name: "README.md", content: description.trim() + "\n" }] : [];
  return [...readme, ...scenes.map((scene, i) => {
    const slug = displayName(scene).normalize("NFC").replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 60);
    const title = displayName(scene);
    return {
      name: `${single ? "" : `${i + 1}_`}${slug || "scene"}.py`, content: scene.code,
      ...(title !== scene.heading && { title }), ...(scene.selection && { scene: scene.selection }),
    };
  })];
}

/** Why a collection can't be published as it is, or null. */
export function publishProblem(collection, scenes) {
  if (!scenes.length) return "Add a scene first.";
  if (collection.title === UNTITLED) return "Give the collection a name first: it is what readers see.";
  if (scenes.length > MAX_SCENES) return `A gist from here can have at most ${MAX_SCENES} scenes.`;
  const empty = scenes.find((scene) => !scene.code.trim());
  if (empty) return `“${displayName(empty)}” is empty. Write some code${collection.single ? "" : " or remove it from the collection"}.`;
  const bytes = new TextEncoder().encode(JSON.stringify(collectionFiles(collection, scenes))).length;
  if (bytes > MAX_BYTES) return `This ${collection.single ? "scene" : "collection"} is too large to publish (${Math.round(bytes / 1000)} kB of 480).`;
  return null;
}

// The service refuses other names. Such a file of a copied gist stays as it is.
const isServiceName = (name) => name === "README.md" || (name.length <= 120 && /^[\p{L}\p{N}_][\p{L}\p{N}_ .-]*\.py$/u.test(name));

/** Tells whether a collection changed since it was published. Not for security (FNV-1a). */
export function fingerprint(title, files) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(JSON.stringify([title, files]))) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }
  return hash.toString(36);
}

/**
 * What the form sends to the service, remembered until the browser comes back.
 * `asNew` leaves the gist it was published as alone; `source` ({ gist, files }) is
 * the one to update if this browser hasn't published it (GitHub refuses it unless
 * it is the visitor's).
 */
export function beginPublishing(collection, scenes, { asNew = false, source = null } = {}) {
  const files = collectionFiles(collection, scenes);
  const known = asNew ? null : read(PUBLISHED)[collection.id] ?? source;
  const ref = crypto.randomUUID();
  const publishing = Object.fromEntries(Object.entries(read(PUBLISHING)).filter(([, { at }]) => Date.now() - at < HOUR));
  publishing[ref] = {
    collection: collection.id, title: collection.title, files: files.map((file) => file.name),
    print: fingerprint(collection.title, files), at: Date.now(), update: known?.gist ?? null,
  };
  write(PUBLISHING, publishing);
  return { version: 1, ref, title: collection.title, gist: known?.gist ?? null, previous: (known?.files ?? []).filter(isServiceName), files };
}

/** On published/: the record of what was just published, or null for any other link. */
export function finishPublishing(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const gist = params.get("gist") ?? "";
  if (!/^[0-9a-f]{5,64}$/.test(gist)) return null;
  const published = read(PUBLISHED);
  const publishing = read(PUBLISHING);
  const owner = /^[\w-]{1,39}$/.test(params.get("owner")) ? params.get("owner") : null;
  const ref = params.get("ref");
  if (!Object.hasOwn(publishing, ref)) {
    // Reloading the page.
    return Object.values(published).find((record) => record.gist === gist) ?? null;
  }
  const { collection, title, files, print, update } = publishing[ref];
  const record = { gist, owner, title, files, print, at: Date.now(), updated: update === gist };
  delete publishing[ref];
  try {
    write(PUBLISHED, { ...published, [collection]: record });
    write(PUBLISHING, publishing);
  } catch {
    return { ...record, unsaved: true };
  }
  return record;
}

/** The published collections, also as other tabs publish. */
export function usePublished() {
  const records = reactive(read(PUBLISHED));
  function onStorage({ key }) {
    if (key !== PUBLISHED) return;
    const now = read(PUBLISHED);
    for (const id of Object.keys(records)) if (!(id in now)) delete records[id];
    Object.assign(records, now);
  }
  globalThis.addEventListener?.("storage", onStorage);
  function forget(id) {
    const { [id]: gone, ...rest } = read(PUBLISHED);
    delete records[id];
    try {
      if (gone) write(PUBLISHED, rest);
    } catch { /* A leftover record is harmless. */ }
  }
  return { records, forget, stop: () => globalThis.removeEventListener?.("storage", onStorage) };
}
