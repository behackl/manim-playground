import { pythonLanguage } from "@codemirror/lang-python";

// Candidates only. Don't import the module to discover classes: even the code
// between two class declarations can have side effects. Keep duplicate names
// so a saved selection can't silently resolve to a different definition.
export function sceneClasses(source) {
  if (!source.includes("class")) return [];
  const names = [];
  const bases = new Set();
  const text = (node) => source.slice(node.from, node.to);
  const tree = pythonLanguage.parser.parse(source);
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    const cls = node.name === "DecoratedStatement" ? node.getChild("ClassDefinition") : node;
    if (cls?.name !== "ClassDefinition") continue;
    const name = cls.getChild("VariableName");
    const args = cls.getChild("ArgList");
    if (!name || !args) continue;
    for (let arg = args.firstChild; arg; arg = arg.nextSibling) {
      if (arg.name !== "VariableName" && arg.name !== "MemberExpression") continue;
      if (arg.prevSibling?.name === "AssignOp" || arg.nextSibling?.name === "AssignOp") continue;
      const base = text(arg);
      if (base.endsWith("Scene") || bases.has(base)) {
        names.push(text(name));
        bases.add(text(name));
        break;
      }
    }
  }
  return names;
}

export function selectionError(names, selected) {
  if (!selected) return "";
  const matches = names.filter((name) => name === selected);
  if (!matches.length) return `Scene “${selected}” not found. Choose another scene or restore the class.`;
  if (matches.length > 1) return `Several scenes are named “${selected}”. Give them distinct names.`;
  return "";
}
