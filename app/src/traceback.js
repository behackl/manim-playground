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
