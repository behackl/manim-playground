// Python tracebacks from a run, read for the editor: where in the scene's code
// it failed, and the error itself. The scene is compiled as "<scene>"
// (manim_web.run), so its frames say `File "<scene>", line N`.

/**
 * `{ line, column, message, frames }` for a traceback, or null if it doesn't
 * point into the scene. `line` is the deepest frame in the scene (the user's
 * code closest to the error); `column` comes with syntax errors (their caret).
 * `frames` are all lines in the scene, outermost first.
 */
export function sceneError(traceback) {
  if (typeof traceback !== "string") return null;
  const lines = traceback.trimEnd().split("\n");
  const frames = [];
  let caret = null;
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^\s*File "<scene>", line (\d+)/);
    if (!match) continue;
    frames.push(Number(match[1]));
    // A syntax error shows the line and a caret under the column:
    //   File "<scene>", line 5
    //     self.play(Create(Circle())
    //              ^
    const code = lines[i + 1], marker = lines[i + 2];
    if (code !== undefined && marker !== undefined && /^\s*\^+\s*$/.test(marker) && !/^\s*File /.test(code)) {
      // Python strips the line's indent and indents both lines by 4.
      const shown = code.match(/^\s*/)[0].length;
      caret = { line: Number(match[1]), offset: marker.indexOf("^") - shown, text: code.slice(shown) };
    }
  }
  if (!frames.length) return null;
  const message = lines.findLast((line) => /^[A-Za-z_][\w.]*(Error|Exception|Warning|Exit|Interrupt)\b|^[A-Za-z_][\w.]*: /.test(line))
    ?? lines.at(-1);
  const line = frames.at(-1);
  return {
    line,
    // Relative to the line's text without its indent; the editor adds that back.
    column: caret && caret.line === line ? Math.max(0, caret.offset) : null,
    caretText: caret?.line === line ? caret.text : null,
    message: message.trim().replace(/^[\w.]+\.(\w+(Error|Exception))/, "$1"),
    frames,
  };
}

/**
 * What a traceback says the browser version can't do, in words for people, or
 * null for any other error. The messages come from the wgpu renderer (Manim) and
 * from the stand-ins for missing modules (app/py/browser_shims.py).
 */
export function browserLimit(traceback) {
  if (typeof traceback !== "string") return null;
  const draw = traceback.match(/CapabilityError: The wgpu renderer (?:cannot|does not) draw (.+?)(?: yet)?\.?\s*$/);
  if (draw) {
    const what = { "color fields": "lines or areas whose color varies this way" }[draw[1]] ?? draw[1];
    return `The browser version can’t draw ${what} yet.`;
  }
  const missing = traceback.match(/NotImplementedError: (.+) \([\w.]+\) is not available in the browser\s*$/);
  if (missing) return `The browser version doesn’t have ${missing[1]}.`;
  const module = traceback.match(/ModuleNotFoundError: (?:No module named|The module) '([\w.]+)'/);
  return module ? `The browser version doesn’t have the Python package “${module[1]}”.` : null;
}
