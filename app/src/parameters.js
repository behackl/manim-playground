import { pythonLanguage } from "@codemirror/lang-python";

// Only plain Python strings and finite decimal numbers. Never evaluate an
// annotation, including the values offered as choices by a select.
function string(text) {
  const match = /^(["'])((?:\\[\\'"]|(?!\1)[^\\])*)\1$/.exec(text);
  return match?.[2].replace(/\\([\\'"])/g, "$1");
}

function number(text) {
  if (!/^[+-]?(?:(?:0|[1-9]\d*)(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

// Parse the comment as a Python call so commas inside strings stay inside
// strings. Bind positional arguments first, then keywords, with label always
// keyword-only. Unknown or repeated arguments invalidate the entire control.
function annotation(comment) {
  const code = /^#\s*@((?:slider|number|color|checkbox|select)(?:\s*\(.*\))?)\s*$/.exec(comment)?.[1];
  if (!code) return null;
  const root = pythonLanguage.parser.parse(code).topNode;
  const statement = root.firstChild, expr = statement?.firstChild;
  if (statement?.name !== "ExpressionStatement" || statement.nextSibling || expr?.nextSibling) return null;
  const text = (node) => code.slice(node.from, node.to);
  if (expr?.name === "VariableName") return { kind: text(expr) };
  if (expr?.name !== "CallExpression" || expr.firstChild.name !== "VariableName") return null;
  const kind = text(expr.firstChild), args = expr.lastChild;
  if (args.name !== "ArgList" || args.lastChild?.name !== ")") return null;
  const spec = { kind };
  const keys = kind === "slider" || kind === "number" ? ["min", "max", "step"] : [];
  const choices = [];
  let keyword = false, position = 0;
  let node = args.firstChild.nextSibling;
  while (node && node.name !== ")") {
    let key;
    if (node.name === "VariableName" && node.nextSibling?.name === "AssignOp") {
      if (text(node.nextSibling) !== "=") return null;
      keyword = true;
      key = text(node);
      node = node.nextSibling.nextSibling;
    } else if (keyword) return null;
    else if (kind !== "select") key = keys[position++];
    if (!node || node.type.isError) return null;
    const literal = text(node);
    if (key === "label") {
      if (spec.label) return null;
      spec.label = string(literal)?.trim();
      if (!spec.label) return null;
    } else if (kind === "select" && !keyword) {
      const title = string(literal);
      if (title == null && number(literal) == null && !["VariableName", "Boolean", "None"].includes(node.name)) return null;
      choices.push({ literal, title: title ?? literal });
    } else {
      if (!keys.includes(key) || key in spec) return null;
      spec[key] = number(literal);
      if (spec[key] == null) return null;
    }
    node = node.nextSibling;
    if (node?.name === ",") node = node.nextSibling;
    else if (node?.name !== ")") return null;
  }
  if (kind === "select") spec.choices = choices;
  return spec;
}

function inRange(value, { min, max, step }) {
  if (!Number.isFinite(value) || (min != null && value < min) || (max != null && value > max)) return false;
  if (step === "any") return true;
  const ticks = (value - (min ?? 0)) / step;
  return Number.isSafeInteger(Math.round(ticks)) && Math.abs(ticks - Math.round(ticks)) < 1e-8;
}

function control(literal, spec, colors) {
  if (spec.kind === "checkbox") {
    return /^(True|False)$/.test(literal) ? { type: "checkbox", value: literal === "True" } : null;
  }
  if (spec.kind === "color") {
    const value = Object.hasOwn(colors, literal) ? colors[literal] : string(literal);
    return /^#[\da-f]{6}$/i.test(value) ? { type: "color", value } : null;
  }
  if (spec.kind === "select") {
    const options = spec.choices;
    if (!options?.length || new Set(options.map((o) => o.title)).size !== options.length) return null;
    // The assignment and option may use different quote styles.
    const title = string(literal);
    const selected = options.find((o) => o.literal === literal || (title != null && string(o.literal) === title));
    return selected ? { type: "select", value: selected.literal, options } : null;
  }
  const slider = spec.kind === "slider";
  const { min, max, step = slider ? 1 : "any" } = spec;
  if (slider && (min == null || max == null || step > max - min)) return null;
  if ((min != null && max != null && min >= max) || (step !== "any" && step <= 0)) return null;
  const field = { type: slider ? "range" : "number", min, max, step, value: number(literal) };
  return inRange(field.value, field) ? field : null;
}

export function parameters(source, colors = {}) {
  if (!source.includes("@")) return [];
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
    const spec = annotation(text(comment));
    if (!spec) continue;
    const literal = text(value);
    const field = control(literal, spec, colors);
    if (!field) continue;
    const words = name.replaceAll("_", " ").trim() || name;
    const label = spec.label ?? words.replace(/^./, (c) => c.toUpperCase());
    fields.push({ name, label, from: value.from, to: value.to, literal, ...field });
  }
  return fields.filter((field) => !duplicates.has(field.name));
}

export function replacement(field, value) {
  if (field.type === "checkbox") return value ? "True" : "False";
  if (field.type === "select") return field.options.find((o) => o.literal === value)?.literal ?? null;
  if (field.type === "color") {
    const quote = field.literal.startsWith("'") ? "'" : '"';
    return /^#[\da-f]{6}$/i.test(value) ? quote + value + quote : null;
  }
  if (!inRange(value, field)) return null;
  return Number.isSafeInteger(value) && /[.e]/i.test(field.literal) ? value + ".0" : String(value);
}
