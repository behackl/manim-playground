import { pythonLanguage } from "@codemirror/lang-python";

// Read only a plain string as the first module statement. Don't parse entire
// collections just to label the files, or evaluate Python to decode escapes.
export function docstring(source) {
  const head = source.slice(0, 16384).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  let statement = pythonLanguage.parser.parse(head).topNode.firstChild;
  while (statement?.name === "Comment") statement = statement.nextSibling;
  if (statement?.name !== "ExpressionStatement") return null;
  const string = statement.firstChild;
  if (string?.name !== "String" || string.nextSibling || string.lastChild?.type.isError) return null;

  // Lezer also calls byte literals String and recovers from missing quotes.
  const literal = head.slice(string.from, string.to);
  const start = literal.match(/^[ru]?("""|'''|"|')/i);
  if (!start || !literal.endsWith(start[1])) return null;
  const body = literal.slice(start[0].length, -start[1].length).trim();
  if (!body) return null;
  const [title, ...lines] = body.split("\n");
  const line = head.slice(0, string.from).split("\n").length;
  return { title: title.trim(), instructions: lines.join("\n").trim(), line };
}
