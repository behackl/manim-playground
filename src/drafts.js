// Drafts per example in localStorage. Storage is optional: missing,
// invalid, or full storage never blocks the editor.
const KEY = "manim.playground.workbench.v1";

export function loadDrafts(examples, fallback) {
  const saved = { selected: fallback, drafts: {} };
  try {
    const prior = JSON.parse(localStorage.getItem(KEY));
    if (prior && Object.hasOwn(examples, prior.selected)) saved.selected = prior.selected;
    for (const name of Object.keys(examples)) {
      if (typeof prior?.drafts?.[name] === "string") saved.drafts[name] = prior.drafts[name];
    }
  } catch { /* start fresh */ }
  return saved;
}

/** Returns whether the drafts were saved. */
export function saveDrafts(saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}
