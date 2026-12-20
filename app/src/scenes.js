import { reactive } from "vue";
import { sceneClasses } from "./classes.js";

// The user's scenes, in localStorage: the code, a name (the last Scene class
// in it), the example or link it came from (`origin`, remote.js), and when it
// was last edited. Scenes from links are `trusted` once the user runs them;
// until then they are not run on their own. Scenes that
// were never edited (`pristine`) go when another scene is opened or added:
// they are one click away in the gallery anyway. Storage is
// optional: missing, invalid or full storage never blocks the editor.
const KEY = "manim.playground.scenes.v1";
const OLD_KEY = "manim.playground.workbench.v1"; // drafts per example, before scenes
const LIMIT = 20;

/** What a scene is called: the user's title, else its class name. */
export const displayName = (scene) => scene?.title || scene?.selection || scene?.name || "Untitled";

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
        list: saved.list.filter((s) => s && typeof s.id === "string" && typeof s.code === "string"),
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
    return { current: list[0]?.id ?? null, list };
  } catch {
    return { current: null, list: [] };
  }
}

export function useScenes(examples) {
  const store = reactive(read(examples));
  const state = reactive({ saved: true });

  function save() {
    store.list.sort((a, b) => b.edited - a.edited);
    store.list.splice(LIMIT);
    try {
      localStorage.setItem(KEY, JSON.stringify(store));
      state.saved = true;
    } catch {
      state.saved = false;
    }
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
    const scene = { id: newId(), code, name: sceneName(code), title, example, edited: Date.now(), pristine: true,
                    origin, trusted: !origin };
    if (origin?.kind === "gist") scene.original = code;
    store.list.unshift(scene);
    store.current = scene.id;
    save();
    return scene;
  }

  // Match a gist by the file we imported, never by the text now in the editor.
  // Keep the text check even without a revision (and don't guess for old drafts).
  function openGist(origin, original, title) {
    const known = store.list.find((s) => s.origin?.kind === "gist"
      && s.origin.id === origin.id && s.origin.file === origin.file
      && s.origin.revision === origin.revision && s.original === original);
    return known ? open(known.id) : add(original, null, origin, title || origin.file.replace(/\.py$/i, ""));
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

  function remove(id) {
    const index = store.list.findIndex((s) => s.id === id);
    if (index >= 0) store.list.splice(index, 1);
    if (store.current === id) store.current = store.list[0]?.id ?? null;
    save();
  }

  return { store, state, current, add, open, openGist, update, remove, trust, rename, select };
}
