import { StateEffect, StateField, Prec } from "@codemirror/state";
import { EditorView, closeHoverTooltips, hasHoverTooltips, hoverTooltip, keymap, showTooltip } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import { closeCompletion } from "@codemirror/autocomplete";

// Lezer only decides when to ask. Jedi resolves the symbol, call and parameter.
function wordAt(state, pos, side) {
  const node = syntaxTree(state).resolveInner(pos, side);
  return node.name === "VariableName" || node.name === "PropertyName" ? node : null;
}

function inCall(state, pos) {
  for (let node = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === "Comment") return false;
    if (node.name === "ArgList" && node.parent.name === "CallExpression" &&
        (pos < node.to || node.lastChild?.name !== ")")) return true;
  }
  return false;
}

function tooltip(pos, info, end) {
  return { pos, end, above: true, create() {
    const dom = document.createElement("div");
    dom.className = "python-help";
    dom.setAttribute("role", "tooltip");
    if (info.name) {
      const code = document.createElement("code");
      code.append(info.name);
      if (info.params) {
        code.append("(");
        info.params.forEach((text, i) => {
          if (i) code.append(", ");
          const part = document.createElement(i === info.active ? "strong" : "span");
          part.textContent = text;
          code.append(part);
        });
        code.append(")");
      }
      dom.append(code);
    }
    if (info.doc) dom.append(info.doc);
    return { dom };
  } };
}

const setHint = StateEffect.define();
const hint = StateField.define({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setHint)) return effect.value;
    return tr.docChanged || tr.selection ? null : value;
  },
});

export function editorHelp(provider) {
  let timer, request = 0;
  async function lookup(doc, pos, kind) {
    const line = doc.lineAt(pos);
    // CodeMirror counts UTF-16 units, Jedi counts Python characters.
    const column = Array.from(doc.sliceString(line.from, pos)).length;
    try {
      return await provider.help?.({ code: doc.toString(), line: line.number, column, kind });
    } catch { return null; } // stopped worker or unavailable Jedi
  }

  const hover = hoverTooltip(async (view, pos, side) => {
    const word = wordAt(view.state, pos, side);
    if (!word) return null;
    const { doc } = view.state, id = request;
    const info = await lookup(doc, word.to, "doc");
    if (!info || id !== request || doc !== view.state.doc) return null;
    return tooltip(word.from, info, word.to);
  }, { hideOnChange: true, hoverTime: 450 });

  function cancel() {
    clearTimeout(timer);
    request++;
  }
  function dismiss(view) {
    cancel();
    if (!view.state.field(hint) && !hasHoverTooltips(view.state)) return false;
    view.dispatch({ effects: [setHint.of(null), closeHoverTooltips] });
    return true;
  }
  async function ask(view, explicit) {
    const { state } = view, pos = state.selection.main.head;
    const word = explicit && (wordAt(state, pos, -1) || wordAt(state, pos, 1));
    const id = request;
    const call = inCall(state, pos);
    let info = word && await lookup(state.doc, word.to, "doc");
    if (!info && call && id === request) info = await lookup(state.doc, pos, "call");
    if (id !== request || state.doc !== view.state.doc || (!explicit && !view.hasFocus)) return;
    if (!info && explicit) info = { doc: "No documentation available here." };
    if (info) view.dispatch({ effects: setHint.of(tooltip(pos, info)) });
  }
  function showDocs(view) {
    dismiss(view);
    closeCompletion(view);
    view.focus();
    ask(view, true);
    return true;
  }
  return {
    showDocs,
    extension: [
      hint, hover,
      showTooltip.compute([hint, hover.active], (state) => state.field(hover.active).length ? null : state.field(hint)),
      EditorView.focusChangeEffect.of((_, focused) => focused ? null : setHint.of(null)),
      EditorView.updateListener.of(({ view, docChanged, selectionSet, focusChanged }) => {
        if (!docChanged && !selectionSet && !focusChanged) return;
        cancel();
        if (view.hasFocus && view.state.selection.main.empty && (docChanged || selectionSet)) {
          timer = setTimeout(() => ask(view, false), 180);
        }
      }),
      Prec.highest(keymap.of([{ key: "F1", run: showDocs }, { key: "Escape", run: dismiss }])),
    ],
  };
}
