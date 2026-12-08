import { computed, ref, watchEffect } from "vue";

// The page's inline script sets data-theme and data-color-scheme before the
// first paint; this keeps them in sync afterwards.
const KEY = "manim.playground.theme";
const root = document.documentElement;
const media = matchMedia("(prefers-color-scheme: dark)");

export const themeChoice = ref(root.dataset.theme || "system");
const systemDark = ref(media.matches);
media.addEventListener("change", (e) => { systemDark.value = e.matches; });

export const colorScheme = computed(() =>
  themeChoice.value === "system" ? (systemDark.value ? "dark" : "light") : themeChoice.value);

watchEffect(() => {
  if (themeChoice.value === "system") delete root.dataset.theme;
  else root.dataset.theme = themeChoice.value;
  root.dataset.colorScheme = colorScheme.value;
});

export function setTheme(value) {
  themeChoice.value = value;
  try { localStorage.setItem(KEY, value); } catch { /* still applies to this tab */ }
}
