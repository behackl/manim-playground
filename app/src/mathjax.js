// MathJax without a DOM, for the Python worker (python.worker.js imports this
// on first use). TeX in, SVG out: the glyphs as paths (no font cache), \cssId
// for MathTex's parts, textmacros for $...$ inside Tex (all packages).
// The page uses the same file for formulas in descriptions (markdown.js).
import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const document = mathjax.document("", {
  InputJax: new TeX({ packages: AllPackages }),
  OutputJax: new SVG({ fontCache: "none" }),
});

// What the SVG of a formula needs, and nothing else.
const ELEMENTS = new Set(["svg", "g", "path", "rect", "line", "ellipse", "polygon", "text"]);
const ATTRIBUTES = new Set([
  "xmlns", "width", "height", "viewBox", "role", "focusable", "preserveAspectRatio", "transform", "fill", "stroke",
  "stroke-width", "stroke-dasharray", "stroke-linecap", "font-size", "font-family", "d", "x", "y", "x1", "x2", "y1", "y2", "rx", "ry",
  "cx", "cy", "points", "data-line", "data-frame", // the last two for style.css
]);
const STYLE = /^(?:(?:vertical-align|min-width): -?[\d.]+(?:ex)?;\s*)*$/;

function clean(parent) {
  for (const node of [...adaptor.childNodes(parent)]) {
    const kind = adaptor.kind(node);
    if (kind === "#text") continue; // escaped when written
    if (kind === "a") { // \href: keep what it shows
      clean(node);
      for (const child of [...adaptor.childNodes(node)]) adaptor.insert(child, node);
    }
    if (!ELEMENTS.has(kind)) {
      adaptor.remove(node);
      continue;
    }
    for (const { name, value } of adaptor.allAttributes(node)) {
      const fine = name === "style" ? STYLE.test(value) : ATTRIBUTES.has(name) && /^[\w\s.,:/#%()+-]*$/.test(value);
      if (!fine) adaptor.removeAttribute(node, name);
    }
    clean(node);
  }
}

/**
 * The SVG for TeX from strangers, to put into the page. Macros can set links,
 * styles and classes, and MathJax writes some values unescaped (its "safe"
 * extension misses the font of \unicode), so check the result, not the TeX.
 * Null if the TeX has an error.
 */
export function texToSafeSvg(tex, display) {
  const container = document.convert(tex, { display: !!display });
  if (adaptor.innerHTML(container).includes('data-mml-node="merror"')) return null;
  clean(container);
  return adaptor.innerHTML(container);
}

/** The SVG of `tex` as text. */
export function texToSvg(tex, display) {
  return adaptor.innerHTML(document.convert(tex, { display: !!display }));
}
