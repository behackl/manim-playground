import { pythonLanguage } from "@codemirror/lang-python";
import JSON5 from "json5";

// A small subset of Colab Forms. The comment describes a control, never
// an expression. In particular, do not evaluate even the right-hand side.
function control(literal, spec) {
  if (spec?.type === "boolean" && /^(True|False)$/.test(literal)) {
    return { type: "checkbox", value: literal === "True" };
  }
  if (spec?.type === "string" && /^(["'])#[\da-f]{6}\1$/i.test(literal)) {
    return { type: "color", value: literal.slice(1, -1) };
  }
  if (spec?.type !== "slider" || !/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(literal)) return null;
  const { min, max, step = 1 } = spec;
  const value = Number(literal);
  if (![min, max, step, value].every(Number.isFinite) || min >= max || step <= 0 ||
      step > max - min || value < min || value > max) return null;
  // Don't let the range input silently round a manually edited value.
  const ticks = (value - min) / step;
  if (!Number.isSafeInteger(Math.round((max - min) / step)) ||
      Math.abs(ticks - Math.round(ticks)) > 1e-8) return null;
  return { type: "range", value, min, max, step };
}

export function parameters(source) {
  if (!source.includes("@param")) return [];
  const text = (node) => source.slice(node.from, node.to);
  const fields = [], seen = new Set(), duplicates = new Set();
  const tree = pythonLanguage.parser.parse(source);
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    if (node.name !== "AssignStatement" && node.name !== "UpdateStatement") continue;
    const target = node.firstChild;
    if (target?.name !== "VariableName") continue;
    const name = text(target);
    if (seen.has(name)) duplicates.add(name);
    seen.add(name);
    const op = target.nextSibling, value = node.lastChild, comment = node.nextSibling;
    if (op?.name !== "AssignOp" || op.nextSibling?.from !== value.from ||
        comment?.name !== "Comment" || (node.from && source[node.from - 1] !== "\n") ||
        source.slice(node.from, comment.from).includes("\n")) continue;
    const match = /^#\s*@param\s*(\{.*\})\s*$/.exec(text(comment));
    if (!match) continue;
    const literal = text(value);
    let spec;
    try { spec = JSON5.parse(match[1]); } catch { continue; }
    const field = control(literal, spec);
    if (field) fields.push({ name, from: value.from, to: value.to, literal, ...field });
  }
  return fields.filter((field) => !duplicates.has(field.name));
}

// Only emit Python literals, even if an input is changed programmatically.
export function replacement(field, value) {
  if (field.type === "checkbox") return value ? "True" : "False";
  if (field.type === "color") {
    const quote = field.literal[0];
    return /^#[\da-f]{6}$/i.test(value) ? quote + value + quote : null;
  }
  if (!Number.isFinite(value) || value < field.min || value > field.max) return null;
  return Number.isSafeInteger(value) && field.literal.includes(".") ? value + ".0" : String(value);
}
