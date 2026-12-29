import { reactive, watch } from "vue";

// How the editor behaves, for all scenes in this browser (Settings.vue).
const KEY = "manim.playground.editor.v1";

export const KEYS = { standard: "Standard", vim: "Vim" };
export const TEXT_SIZES = { 12: "Small", 13: "Normal", 15: "Large", 18: "Larger" };
const DEFAULTS = { keys: "standard", textSize: 13, wrap: false };

/** Saved settings; what is missing or unknown is as in DEFAULTS. */
export function validated(saved) {
  return {
    keys: Object.hasOwn(KEYS, saved?.keys) ? saved.keys : DEFAULTS.keys,
    textSize: Object.hasOwn(TEXT_SIZES, saved?.textSize) ? Number(saved.textSize) : DEFAULTS.textSize,
    wrap: saved?.wrap === true,
  };
}

function read(text) {
  try {
    return validated(JSON.parse(text));
  } catch {
    return { ...DEFAULTS };
  }
}

export function useSettings() {
  let stored = null;
  try { stored = localStorage.getItem(KEY); } catch { /* the settings hold for this visit */ }
  const settings = reactive(read(stored));
  watch(settings, () => {
    const text = JSON.stringify(settings);
    if (text === stored) return;
    stored = text;
    try { localStorage.setItem(KEY, text); } catch { /* as above */ }
  });
  /** For "storage" events: another tab changed them. */
  function sync(event) {
    if (event.key !== KEY) return;
    stored = event.newValue;
    Object.assign(settings, read(stored));
  }
  return { settings, sync };
}
