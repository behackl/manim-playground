import MarkdownIt from "markdown-it";

// Descriptions of scenes (docstrings) and collections (README.md), written by
// anyone: Markdown without HTML, and TeX in $…$ and $$…$$ like on GitHub.
// Images stay links, so that opening a collection contacts no other sites.
//
// Loaded on demand (Markdown.vue), and MathJax only once there is a formula:
// it is the Python worker's own file (vite.config.js, mathjaxBundle), so a
// browser that has rendered MathTex has it already.
const md = new MarkdownIt({ html: false, linkify: true });
md.disable("image");
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false }); // "scene.py" is no site

const link = (tokens, i, options, env, self) => {
  tokens[i].attrSet("target", "_blank");
  tokens[i].attrSet("rel", "noopener noreferrer nofollow");
  return self.renderToken(tokens, i, options);
};
md.renderer.rules.link_open = link;

// $x$: no space inside the dollars, no digit after them ("$5 and $6" is money).
md.inline.ruler.after("escape", "math", (state, silent) => {
  const rest = state.src.slice(state.pos);
  const match = rest.match(/^\$\$([^$]+)\$\$/) ?? rest.match(/^\$((?:\\[^]|[^$\\\s])(?:(?:\\[^]|[^$\\])*?(?:\\[^]|[^$\\\s]))?)\$(?!\d)/);
  if (!match) return false;
  if (!silent) {
    const token = state.push("math", "", 0);
    token.content = match[1].trim();
    token.block = match[0].startsWith("$$");
  }
  state.pos += match[0].length;
  return true;
});
// $$ on a line of its own, up to the next: nothing in between is Markdown.
md.block.ruler.before("fence", "math_block", (state, start, end, silent) => {
  const line = (n) => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]).trim();
  if (state.sCount[start] - state.blkIndent >= 4 || line(start) !== "$$") return false;
  let last = start + 1;
  while (last < end && line(last) !== "$$") last++;
  if (last === end) return false;
  if (!silent) {
    const token = state.push("math", "", 0);
    token.content = state.getLines(start + 1, last, 0, false).trim();
    token.block = true;
    token.map = [start, last + 1];
    state.line = last + 1;
  }
  return true;
}, { alt: ["paragraph", "blockquote", "list"] });
const { fence } = md.renderer.rules;
md.renderer.rules.fence = (tokens, i, ...rest) => tokens[i].info.trim() === "math"
  ? math(tokens[i].content.trim(), true, rest[1]) : fence(tokens, i, ...rest);
md.renderer.rules.math = (tokens, i, options, env) => math(tokens[i].content, tokens[i].block, env);

function math(tex, block, env) {
  env.math = true;
  const label = md.utils.escapeHtml(tex);
  // The TeX itself until MathJax is there, if it can't be loaded, and for errors.
  const shown = env.tex?.(tex, block) ?? `<code>${label}</code>`;
  return `<span class="${block ? "math block" : "math"}" role="img" aria-label="${label}">${shown}</span>`;
}

/**
 * `text` as HTML, and whether it has formulas. `tex` renders one (loadTex);
 * `breaks` keeps line breaks, as docstrings expect.
 */
export function renderMarkdown(text, { tex = null, breaks = false } = {}) {
  const env = { tex };
  md.set({ breaks });
  return { html: md.render(text, env), math: !!env.math };
}

let loading;
export function loadTex() {
  const url = import.meta.env.DEV
    ? new URL("./mathjax.js", import.meta.url).href
    : new URL(`${import.meta.env.BASE_URL}assets/mathjax.js`, location.origin).href;
  loading ??= import(/* @vite-ignore */ url).then((module) => module.texToSafeSvg);
  loading.catch(() => { loading = null; });
  return loading;
}
