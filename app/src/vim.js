import { Vim, vim } from "@replit/codemirror-vim";

// Vim's keys for the editor. A chunk of its own: only who chose them loads it.

/** The extension; it has to come before the editor's other keys. `:w` calls `onWrite`. */
export function vimKeys(onWrite) {
  // Ex commands are global to the package, and the page has one editor.
  Vim.defineEx("write", "w", () => onWrite());
  return vim({ status: true });
}
