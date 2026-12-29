import { reactive } from "vue";
import { sceneClasses } from "./classes.js";
import { docstring } from "./docstring.js";

// The user's scenes, in localStorage: the code, a name (the last Scene class
// in it), the example or link it came from (`origin`, remote.js), and when it
// was last edited. Scenes from links are `trusted` once the user runs them;
// until then they are not run on their own. Scenes that
// were never edited (`pristine`) go when another scene is opened or added:
// they are one click away in the gallery anyway. Edited scenes stay until the
// user deletes them, however many there are. Storage is
// optional: missing, invalid or full storage never blocks the editor.
//
// A collection is an ordered list of these scenes ({ id, title, description, order, edited });
// a scene is in at most one (`scene.collection`).
//
// A copy of a scene from a link is the user's own: it has no `origin`, but
// remembers it as `copied`. A collection copied from a gist has the gist as
// `source` ({ gist, owner, files }), in case it is the user's (Publish.vue).
export const KEY = "manim.playground.scenes.v1";
const OLD_KEY = "manim.playground.workbench.v1"; // drafts per example, before scenes

/** A collection's name until the user gives it one. */
export const UNTITLED = "Untitled collection";

/** What a scene is called: the user's title, else its docstring's, else its class name. */
export const displayName = (scene) => scene?.title || automaticName(scene);
export const automaticName = (scene) => scene?.heading || scene?.selection || scene?.name || "Untitled";
const heading = (code) => docstring(code)?.title.slice(0, 200) ?? "";

export function sceneName(code, classes = sceneClasses(code)) {
  if (classes.length) return classes.at(-1);
  // Best effort for custom base classes and incomplete definitions.
  const names = [...code.matchAll(/^class\s+(\w+)\s*\(/gm)].map((m) => m[1]);
  return names.at(-1) ?? "Untitled";
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function read(examples) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && Array.isArray(saved.list)) {
      return {
        current: typeof saved.current === "string" ? saved.current : null,
        ...validated(saved),
      };
    }
  } catch { /* start fresh */ }
  // Drafts from before: one scene per edited example.
  try {
    const old = JSON.parse(localStorage.getItem(OLD_KEY));
    const list = Object.entries(old?.drafts ?? {})
      .map(([title, code]) => {
        const old = title.toLowerCase();
        const example = examples.find((e) => old === e.title.toLowerCase() || old.endsWith(": " + e.title.toLowerCase()));
        return typeof code === "string"
          ? { id: newId(), code, name: sceneName(code), example: example?.id ?? null, edited: Date.now() }
          : null;
      })
      .filter(Boolean);
    return { current: list[0]?.id ?? null, list, collections: [] };
  } catch {
    return { current: null, list: [], collections: [] };
  }
}

/** Saved scenes and collections that agree on which scene is where. */
function validated(saved) {
  const list = saved.list.filter((s) => s && typeof s.id === "string" && typeof s.code === "string");
  for (const scene of list) scene.heading ??= heading(scene.code); // from before headings
  const collections = (Array.isArray(saved.collections) ? saved.collections : [])
    .filter((c) => c && typeof c.id === "string" && typeof c.title === "string" && Array.isArray(c.order));
  for (const collection of collections) {
    if (typeof collection.description !== "string") collection.description = "";
    const members = list.filter((s) => s.collection === collection.id).map((s) => s.id);
    const known = [...new Set(collection.order)].filter((id) => members.includes(id));
    collection.order = [...known, ...members.filter((id) => !known.includes(id))];
  }
  for (const scene of list) {
    if (scene.collection && !collections.some((c) => c.id === scene.collection)) delete scene.collection;
  }
  return { list, collections };
}

export function useScenes(examples) {
  const store = reactive(read(examples));
  const state = reactive({ saved: true });

  function save() {
    store.list.sort((a, b) => b.edited - a.edited);
    try {
      localStorage.setItem(KEY, JSON.stringify(store));
      state.saved = true;
    } catch {
      state.saved = false;
    }
  }

  // Another tab saved. Without taking over its changes, the next save here
  // would undo them. The scene open in this tab stays, even if deleted there.
  function sync(raw) {
    let saved;
    try {
      saved = validated(JSON.parse(raw));
    } catch { return; }
    const own = current();
    if (own && !saved.list.some((s) => s.id === own.id)) {
      if (!saved.collections.some((c) => c.id === own.collection)) delete own.collection;
      saved.list.unshift(own);
    }
    store.list = saved.list;
    store.collections = validated(saved).collections;
  }

  function current() {
    return store.list.find((s) => s.id === store.current) ?? null;
  }

  function dropPristine() {
    for (const scene of [...store.list]) {
      if (scene.pristine) store.list.splice(store.list.indexOf(scene), 1);
    }
  }

  /**
   * Adds a scene and makes it current. `name` is the last Scene class in the
   * code (it follows the code); `title`, the user's name for it, if any.
   */
  function add(code, example = null, origin = null, title = "") {
    dropPristine();
    const scene = { id: newId(), code, name: sceneName(code), heading: heading(code), title, example, edited: Date.now(), pristine: true,
                    origin, trusted: !origin };
    if (origin?.kind === "gist") scene.original = code;
    store.list.unshift(scene);
    store.current = scene.id;
    save();
    return scene;
  }

  /** The visitor's draft of a gist's file, if any. */
  const draftOf = (origin, original) => store.list.find((s) => !s.collection && s.origin?.kind === "gist"
    && s.origin.id === origin.id && s.origin.file === origin.file
    && s.origin.revision === origin.revision && s.original === original);

  // Match a gist by the file we imported, never by the text now in the editor.
  // Keep the text check even without a revision (and don't guess for old drafts).
  // `selection` is the class its author chose, until the visitor picks another.
  function openGist(origin, original, title, selection = "") {
    const known = draftOf(origin, original);
    if (known) return open(known.id);
    const added = add(original, null, origin, title || origin.file.replace(/\.py$/i, ""));
    if (selection) store.list.find((s) => s.id === added.id).selection = selection;
    save();
    return current();
  }

  /** A scene from a link that contains it (links.js), or the visitor's draft of it. */
  function openLink({ code, title, selection }) {
    const known = store.list.find((s) => !s.collection && s.origin?.kind === "link" && s.original === code);
    if (known) return open(known.id);
    const added = add(code, null, { kind: "link" }, title);
    Object.assign(store.list.find((s) => s.id === added.id), { original: code, selection });
    save();
    return current();
  }

  /**
   * The user's own copy of code from elsewhere, now current. It stays untrusted
   * until they run it, if they haven't run the original.
   */
  function copy({ code, title = "", selection = "", trusted = false }, copied) {
    const added = add(code, null, null, title);
    Object.assign(store.list.find((s) => s.id === added.id), { selection, trusted, copied, pristine: false });
    save();
    return current();
  }

  function open(id) {
    if (store.current !== id) store.list = store.list.filter((s) => !s.pristine || s.id === id);
    store.current = id;
    save();
    return current();
  }

  function update(code, classes) {
    const scene = current();
    if (!scene || scene.code === code) return;
    scene.code = code;
    // Resetting a draft can reintroduce external code the visitor removed before Run.
    if (scene.original === code) scene.trusted = false;
    scene.pristine = false;
    scene.name = sceneName(code, classes);
    scene.heading = heading(code);
    scene.edited = Date.now();
    save();
  }

  /** Names the current scene; an empty title goes back to the class name. */
  function rename(title) {
    const scene = current();
    if (!scene) return;
    const clean = title.trim().replace(/\s+/g, " ").slice(0, 80);
    if (clean === (scene.title ?? "")) return;
    scene.title = clean;
    // A named scene is the user's: it stays when another one opens.
    scene.pristine = false;
    save();
  }

  function select(name) {
    const scene = current();
    if (!scene || scene.selection === name) return;
    scene.selection = name;
    delete scene.duration;
    scene.pristine = false;
    if (scene.origin) scene.trusted = false;
    save();
  }

  /** The user ran it: from now on it runs like their own. */
  function trust(id) {
    const scene = store.list.find((s) => s.id === id);
    if (!scene || scene.trusted) return;
    scene.trusted = true;
    save();
  }

  /** How long it was when last rendered, in seconds: what to expect of the next time. */
  function rendered(id, duration) {
    const scene = store.list.find((s) => s.id === id);
    if (!scene || scene.duration === duration) return;
    scene.duration = duration;
    save();
  }

  /** Deletes a scene. Returns what restore() needs to undo it. */
  function remove(id) {
    const index = store.list.findIndex((s) => s.id === id);
    if (index < 0) return null;
    const scene = store.list[index];
    const removed = { scene: { ...scene }, place: collection(scene.collection)?.order.indexOf(id) };
    leave(scene);
    store.list.splice(index, 1);
    if (store.current === id) store.current = store.list[0]?.id ?? null;
    save();
    return removed;
  }
  function restore({ scene, place }) {
    if (store.list.some((s) => s.id === scene.id)) return;
    const from = collection(scene.collection);
    const back = { ...scene, pristine: false };
    if (from) from.order.splice(place, 0, scene.id);
    else delete back.collection;
    store.list.push(back); // save sorts by date
    save();
  }

  // -- collections --------------------------------------------------------------------
  const collection = (id) => store.collections.find((c) => c.id === id) ?? null;
  /** A collection's scenes, in reading order. */
  const members = (id) => (collection(id)?.order ?? []).map((scene) => store.list.find((s) => s.id === scene));

  function addCollection(title = UNTITLED, { description = "", source } = {}) {
    const added = { id: newId(), title, description, order: [], edited: Date.now(), ...(source && { source }) };
    store.collections.unshift(added);
    save();
    return collection(added.id);
  }

  function renameCollection(id, title) {
    const target = collection(id);
    const clean = title.trim().replace(/\s+/g, " ").slice(0, 100);
    if (!target || !clean || clean === target.title) return;
    target.title = clean;
    target.edited = Date.now();
    save();
  }

  /** Markdown, shown above the scenes. */
  function describe(id, description) {
    const target = collection(id);
    if (!target || description === target.description) return;
    target.description = description.slice(0, 50_000);
    target.edited = Date.now();
    save();
  }

  function leave(scene) {
    const from = collection(scene.collection);
    if (from) {
      from.order = from.order.filter((id) => id !== scene.id);
      from.edited = Date.now();
    }
    delete scene.collection;
  }

  /** Puts a scene at the end of a collection, or back with the other scenes (null). */
  function moveTo(id, target) {
    const scene = store.list.find((s) => s.id === id);
    const to = collection(target);
    if (!scene || (target && !to) || scene.collection === (target ?? undefined)) return;
    leave(scene);
    scene.pristine = false;
    if (to) {
      scene.collection = to.id;
      to.order.push(id);
      to.edited = Date.now();
    } else {
      scene.edited = Date.now(); // the oldest scenes go first
    }
    save();
  }

  /** Moves a scene up (-1) or down (1) in its collection. */
  function reorder(id, by) {
    const target = collection(store.list.find((s) => s.id === id)?.collection);
    const from = target?.order.indexOf(id);
    if (!target || !(from + by in target.order)) return;
    target.order.splice(from + by, 0, ...target.order.splice(from, 1));
    target.edited = Date.now();
    save();
  }

  /** Deletes a collection with its scenes. */
  function removeCollection(id) {
    store.list = store.list.filter((s) => s.collection !== id);
    store.collections = store.collections.filter((c) => c.id !== id);
    if (!current()) store.current = store.list[0]?.id ?? null;
    save();
  }

  return {
    store, state, current, add, open, openGist, openLink, draftOf, copy, update, remove, restore, trust, rendered, rename, select, sync,
    collection, members, addCollection, renameCollection, describe, moveTo, reorder, removeCollection,
  };
}
