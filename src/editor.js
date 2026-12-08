import { EditorView, basicSetup } from "codemirror";
import { keymap } from "@codemirror/view";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import { indentUnit, syntaxHighlighting } from "@codemirror/language";
import { python, pythonLanguage } from "@codemirror/lang-python";
import { oneDarkHighlightStyle } from "@codemirror/theme-one-dark";

// Completion: Jedi (web/py/completion.py, in the Python worker); manim's names
// as a word list while the worker is busy; until Pyodide has loaded manim,
// only Python's own. python.js fills these in.
export const completion = { fromNames: () => null, jedi: null };

const KINDS = { function: "function", class: "class", module: "namespace",
                instance: "variable", statement: "variable", param: "variable",
                keyword: "keyword", property: "property", path: "text" };

async function complete(context) {
  if (!completion.jedi) return completion.fromNames(context);
  // Only after a dot, or on a word of two letters or more (or when asked).
  const word = context.matchBefore(/\w*/);
  const afterDot = context.matchBefore(/\.\w*/);
  if (!context.explicit && !afterDot && (!word || word.to - word.from < 2)) return null;
  const pos = context.pos, line = context.state.doc.lineAt(pos);
  const code = context.state.doc.toString();
  // Wait out a burst of keystrokes before asking the worker.
  await new Promise((r) => setTimeout(r, 40));
  if (context.aborted) return null;
  let found;
  try {
    found = await completion.jedi(code, line.number, pos - line.from);
  } catch (error) {
    console.warn("completion failed", error);
  }
  if (!found) return completion.fromNames(context); // busy running a scene, or failed
  if (context.aborted) return null;
  return {
    from: word ? word.from : pos,
    options: found.map((c, i) => ({ label: c.label, type: KINDS[c.type] ?? "variable",
                                    detail: c.detail || undefined, boost: -i / found.length })),
    validFor: /^\w*$/,
  };
}

const darkTheme = [
  EditorView.theme({
    "&": { color: "var(--text)" },
    ".cm-content": { caretColor: "var(--text)" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--text)" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, & .cm-content ::selection": {
      backgroundColor: "#4c5160",
    },
    ".cm-tooltip": { color: "var(--text)", backgroundColor: "#33302e", borderColor: "var(--line)" },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
      color: "#171d19", backgroundColor: "var(--logo-green)",
    },
  }, { dark: true }),
  syntaxHighlighting(oneDarkHighlightStyle),
];

export function createEditor(parent, { doc, dark, onChange, onRun }) {
  const theme = new Compartment();
  let isDark = dark;
  const extensions = [
    basicSetup, python(),
    EditorView.contentAttributes.of({ "aria-label": "Scene Python source" }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onChange(update.state.doc.toString());
    }),
    // Python is indented by four spaces (PEP 8, and the examples).
    indentUnit.of("    "),
    pythonLanguage.data.of({ autocomplete: complete }),
    // basicSetup also binds Mod-Enter (insert a blank line). Run takes priority.
    Prec.high(keymap.of([{ key: "Mod-Enter", run: () => { onRun(); return true; } }])),
  ];
  const state = (text) => EditorState.create({
    doc: text, extensions: [...extensions, theme.of(isDark ? darkTheme : [])],
  });
  const view = new EditorView({ state: state(doc), parent });
  return {
    /** Replaces the document with a fresh history (Undo must not cross examples). */
    load(text) {
      view.setState(state(text));
      view.scrollDOM.scrollTop = view.scrollDOM.scrollLeft = 0;
    },
    setDark(value) {
      isDark = value;
      view.dispatch({ effects: theme.reconfigure(isDark ? darkTheme : []) });
    },
    code: () => view.state.doc.toString(),
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}
