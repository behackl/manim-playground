import { EditorView, basicSetup } from "codemirror";
import { acceptCompletion, autocompletion } from "@codemirror/autocomplete";
import { indentWithTab } from "@codemirror/commands";
import { Decoration, WidgetType, keymap } from "@codemirror/view";
import { Compartment, EditorState, Prec, StateEffect, StateField } from "@codemirror/state";
import { unifiedMergeView } from "@codemirror/merge";
import { foldable, foldEffect, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { python, pythonLanguage } from "@codemirror/lang-python";
import { HighlightStyle } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { editorHelp } from "./help.js";

// Completion: Jedi (app/py/completion.py, in the Python worker); manim's names
// as a word list while the worker is busy; until Pyodide has loaded manim,
// only Python's own. python.js fills these in.
export const completion = { fromNames: () => null, jedi: null, help: null, warmUp: () => {} };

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

// A parameter preview is just a line decoration. Only an explicit jump
// changes the editor's selection or scroll position.
const highlightParameter = StateEffect.define();
const parameterLine = StateField.define({
  create: () => Decoration.none,
  update(marks, tr) {
    if (tr.docChanged) return Decoration.none;
    for (const effect of tr.effects) {
      if (!effect.is(highlightParameter)) continue;
      if (effect.value == null) return Decoration.none;
      const line = tr.state.doc.lineAt(effect.value);
      return Decoration.set(Decoration.line({ class: "cm-parameter-line" }).range(line.from));
    }
    return marks;
  },
  provide: (field) => EditorView.decorations.from(field),
});

// -- the error of the last run, at its line -----------------------------------------
// A tinted line, a caret mark for syntax errors, and the message below the
// line. Editing removes it: the code it was about has changed.
const setError = StateEffect.define();

class ErrorMessage extends WidgetType {
  constructor(message) { super(); this.message = message; }
  eq(other) { return other.message === this.message; }
  toDOM() {
    const element = document.createElement("div");
    element.className = "cm-run-error";
    element.textContent = this.message;
    return element;
  }
}

const errorField = StateField.define({
  create: () => Decoration.none,
  update(marks, transaction) {
    if (transaction.docChanged) return Decoration.none;
    for (const effect of transaction.effects) {
      if (!effect.is(setError)) continue;
      const error = effect.value;
      if (!error || error.line > transaction.state.doc.lines) return Decoration.none;
      const line = transaction.state.doc.line(error.line);
      const ranges = [
        Decoration.line({ class: "cm-run-error-line" }).range(line.from),
        Decoration.widget({ widget: new ErrorMessage(error.message), block: true, side: 1 }).range(line.to),
      ];
      const indent = line.text.match(/^\s*/)[0].length;
      if (error.column !== null && indent + error.column <= line.length) {
        const at = line.from + indent + error.column;
        ranges.splice(1, 0, Decoration.mark({ class: "cm-run-error-caret" }).range(at, Math.min(at + 1, line.to)));
      }
      return Decoration.set(ranges, true);
    }
    return marks;
  },
  provide: (field) => EditorView.decorations.from(field),
});

// One editor theme for both colour schemes: every colour is a token from
// theme.css, so switching the scheme needs nothing here.
const theme = [
  EditorView.theme({
    "&": { color: "var(--text)", backgroundColor: "var(--editor)" },
    ".cm-content": { caretColor: "var(--text)" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--text)" },
    ".cm-matchingBracket": { backgroundColor: "var(--selection)", outline: "1px solid var(--line-strong)" },
    ".cm-tooltip": { color: "var(--text)", backgroundColor: "var(--surface)", borderColor: "var(--line)" },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
      color: "var(--on-accent)", backgroundColor: "var(--accent)",
    },
    ".cm-completionDetail": { color: "var(--dim)" },
    ".cm-foldPlaceholder": { backgroundColor: "var(--raised)", borderColor: "var(--line)", color: "var(--dim)" },
    ".cm-fat-cursor": { background: "var(--accent) !important", color: "var(--on-accent) !important" },
    "&:not(.cm-focused) .cm-fat-cursor": { background: "none !important", outline: "1px solid var(--accent) !important" },
    ".cm-panels": { color: "var(--text)", backgroundColor: "var(--raised)" },
    ".cm-panels-bottom": { borderTop: "1px solid var(--line)" },
    ".cm-run-error-line": { backgroundColor: "color-mix(in srgb, var(--error) 11%, transparent)", boxShadow: "inset 3px 0 0 var(--error)" },
    ".cm-run-error-caret": { borderBottom: "2px solid var(--error)" },
    ".cm-run-error": {
      margin: "2px 0 6px", padding: "3px 10px", borderLeft: "3px solid var(--error)",
      background: "var(--error-bg)", color: "var(--error-text)", fontSize: "12px", whiteSpace: "pre-wrap",
    },
  }),
  syntaxHighlighting(HighlightStyle.define([
    { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword, t.definitionKeyword],
      color: "var(--code-keyword)" },
    { tag: [t.function(t.definition(t.variableName)), t.definition(t.className)],
      color: "var(--code-def)", fontWeight: "600" },
    { tag: [t.function(t.variableName), t.function(t.propertyName), t.className],
      color: "var(--code-name)" },
    { tag: [t.string, t.special(t.string), t.docString], color: "var(--code-string)" },
    { tag: [t.number, t.bool, t.null, t.atom], color: "var(--code-number)" },
    { tag: [t.comment, t.lineComment], color: "var(--code-comment)", fontStyle: "italic" },
    { tag: [t.operator, t.punctuation, t.bracket], color: "var(--code-operator)" },
    { tag: [t.self, t.special(t.variableName)], color: "var(--code-self)" },
    { tag: t.invalid, color: "var(--error)" },
  ])),
];

/** `onSave` is for Vim's `:w`. */
export function createEditor(parent, { doc, onChange, onRun, onSave }) {
  const diff = new Compartment();
  // What the user can set (settings.js). A new document starts with it too.
  const keys = new Compartment(), wrapping = new Compartment();
  let current = { keys: [], wrap: [] };
  const help = editorHelp(completion);
  const extensions = [
    help.extension, basicSetup, python(), diff.of([]),
    EditorView.contentAttributes.of({ "aria-label": "Scene Python source", "aria-describedby": "editor-tab" }),
    // Even a just-opened suggestion should win over indentation. CodeMirror
    // lets Escape followed by Tab move focus out of the editor.
    autocompletion({ interactionDelay: 0 }),
    keymap.of([{ key: "Tab", run: acceptCompletion }, indentWithTab]),
    // Completion loads on first use of the editor (python.worker.js).
    EditorView.domEventHandlers({ focus: () => completion.warmUp(), keydown: () => completion.warmUp() }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onChange(update.state.doc.toString(),
        update.transactions.some((tr) => tr.isUserEvent("parameter")));
    }),
    // Python is indented by four spaces (PEP 8, and the examples).
    indentUnit.of("    "),
    pythonLanguage.data.of({ autocomplete: complete }),
    errorField, parameterLine,
    // Escape, then Tab leaves the editor, also where Vim handles Escape.
    Prec.highest(EditorView.domEventObservers({
      keydown: (event, view) => { if (event.key === "Escape") view.setTabFocusMode(2000); },
    })),
    // basicSetup also binds Mod-Enter (insert a blank line). Run takes priority.
    Prec.high(keymap.of([{ key: "Mod-Enter", run: () => { onRun(); return true; } }])),
  ];
  const state = (text) => EditorState.create({
    // Vim has to come before all other keys.
    doc: text, extensions: [keys.of(current.keys), wrapping.of(current.wrap), ...extensions, theme],
  });
  const view = new EditorView({ state: state(doc), parent });
  let wanted = "standard";
  return {
    /** Follows the settings (settings.js), keeping the document, its history and the selection. */
    async configure({ keys: name, wrap }) {
      wanted = name;
      current.wrap = wrap ? EditorView.lineWrapping : [];
      view.dispatch({ effects: wrapping.reconfigure(current.wrap) });
      view.requestMeasure(); // the text size may be another one
      const extension = name === "vim" ? (await import("./vim.js")).vimKeys(onSave) : [];
      if (wanted !== name) return; // changed again while Vim was loading
      current.keys = extension;
      view.dispatch({ effects: keys.reconfigure(extension) });
    },
    /** Replaces the document with a fresh history (Undo must not cross examples). */
    load(text, foldLine) {
      view.setState(state(text));
      // The instructions are already above the editor. Use Python's normal
      // fold so the first screen shows code, without moving any source lines.
      if (foldLine) {
        const { from, to } = view.state.doc.line(foldLine);
        const range = foldable(view.state, from, to);
        if (range) view.dispatch({ effects: foldEffect.of(range) });
      }
      view.scrollDOM.scrollTop = view.scrollDOM.scrollLeft = 0;
    },
    // Reconfigure the same editor so selection, history and the document survive.
    compare(original) {
      const extension = original == null ? [] : unifiedMergeView({ original, mergeControls: false });
      view.dispatch({ effects: diff.reconfigure(extension) });
    },
    /** Reset just this file, in one undoable edit. */
    replace(text) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text },
                      selection: { anchor: 0 }, scrollIntoView: true, userEvent: "reset" });
    },
    highlightParameter(field) {
      view.dispatch({ effects: highlightParameter.of(field?.from) });
    },
    goToParameter({ from, to }) {
      view.dispatch({ selection: { anchor: from, head: to },
                      effects: EditorView.scrollIntoView(from, { y: "center" }) });
      view.focus();
    },
    parameter({ from, to, literal }, insert) {
      if (view.state.doc.sliceString(from, to) !== literal) return;
      view.dispatch({ changes: { from, to, insert }, userEvent: "parameter" });
    },
    code: () => view.state.doc.toString(),
    /** Marks `error` ({ line, column, message }) and scrolls to it; null clears. */
    showError(error) {
      const effects = [setError.of(error)];
      if (error && error.line <= view.state.doc.lines) {
        effects.push(EditorView.scrollIntoView(view.state.doc.line(error.line).from, { y: "center" }));
      }
      view.dispatch({ effects });
    },
    docs: () => help.showDocs(view),
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}
