// MathJax without a DOM, for the Python worker (python.worker.js imports this
// on first use). TeX in, SVG out: the glyphs as paths (no font cache), \cssId
// for MathTex's parts, textmacros for $...$ inside Tex (all packages).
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

/** The SVG of `tex` as text. */
export function texToSvg(tex, display) {
  return adaptor.innerHTML(document.convert(tex, { display: !!display }));
}
