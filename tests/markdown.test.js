import assert from "node:assert/strict";
import { test } from "node:test";
import { renderMarkdown } from "../app/src/markdown.js";
import { texToSafeSvg, texToSvg } from "../app/src/mathjax.js";

const html = (text, options) => renderMarkdown(text, options).html.trim();
const tex = (source, block) => `[${block ? "block" : "inline"}: ${source}]`;

test("Markdown without HTML, images or unsafe links", () => {
  assert.equal(html("a *b*"), "<p>a <em>b</em></p>");
  assert.equal(html('<img src=x onerror="alert(1)">'), "<p>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</p>");
  assert.doesNotMatch(html("![track](https://evil.example/x.png)"), /<img/);
  assert.doesNotMatch(html("[x](javascript:alert(1)) [y](data:text/html,x)"), /href/);
  assert.match(html("[x](https://example.org)"), /target="_blank" rel="noopener noreferrer nofollow"/);
  assert.doesNotMatch(html("see scene.py"), /<a/);
});

test("line breaks stay in docstrings only", () => {
  assert.match(html("a\nb", { breaks: true }), /<br>/);
  assert.doesNotMatch(html("a\nb"), /<br>/);
});

test("formulas", () => {
  assert.match(html("so $x_1 * y * z$ is", { tex }), /so <span[^>]+>\[inline: x_1 \* y \* z\]<\/span> is/);
  assert.match(html("$$\na\n\n- b\n= c\n$$", { tex }), /\[block: a\n\n- b\n= c\]/);
  assert.match(html("given $$x$$ here", { tex }), /\[block: x\]/);
  assert.match(html("```math\nx\n```", { tex }), /\[block: x\]/);
  for (const text of ["costs $5 and $6", "\\$x$", "`$x$`", "$ x $", "$$\nunclosed"]) {
    assert.equal(renderMarkdown(text, { tex }).math, false, text);
  }
  assert.match(html("$a<b$"), /aria-label="a&lt;b"><code>a&lt;b<\/code>/);
});

test("TeX from strangers can't put links, styles or markup into the page", () => {
  for (const source of [
    "\\href{javascript:alert(1)}{x}", "\\mmlToken{mi}[href='javascript:alert(1)']{x}", "\\style{position:fixed}{x}",
    "\\mmlToken{mi}[style='position:fixed;top:0']{x}", "\\class{primary}{x}", "\\mmlToken{mi}[class='primary']{x}",
    "\\text{<img src=x onerror=alert(1)>}", "\\mmlToken{mi}[id='\"><script>']{x}", "\\unicode[\"><script>]{65}",
    "\\unicode[x\" onload=\"alert(1)]{65}", "\\color{x\" onload=\"alert(1)}{x}", "\\mmlToken{mi}[mathcolor='x\" onload=\"alert(1)']{x}",
    "\\bbox[border:1px solid red;position:fixed]{x}", "\\bbox[url(https://evil.example)]{x}",
  ]) {
    const svg = texToSafeSvg(source, false);
    if (svg === null) continue; // an error: shown as TeX
    assert.match(svg, /^<svg/, source);
    assert.doesNotMatch(svg, /<a[\s>]|javascript:|<img|<script|position: ?fixed|class=|onload="|evil/i, `${source}\n${svg}`);
  }
  assert.equal(texToSafeSvg("\\frac{x", false), null);
  assert.match(html("$\\frac{x$", { tex: texToSafeSvg }), /<code>\\frac\{x<\/code>/);
  // Ordinary formulas look the same; the worker's TeX is unrestricted.
  for (const source of ["\\frac{\\sqrt[3]{x}}{\\color{red}{y}}", "\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}", "\\boxed{\\text{für } x}", "\\begin{align}a&=b\\\\&=c\\end{align}"]) {
    const strip = (svg) => svg.replace(/ (?:data-(?!line|frame)[\w-]+|class|id|role)="[^"]*"/g, "");
    assert.equal(texToSafeSvg(source, true), strip(texToSvg(source, true)));
  }
  assert.match(texToSvg("\\cssId{part}{x}", false), /id="part"/);
});
