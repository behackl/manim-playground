import assert from "node:assert/strict";
import test from "node:test";

import { docstring } from "../app/src/docstring.js";

test("the first nonempty line of a module docstring, after a shebang and comments", () => {
  const source = `#!/usr/bin/env python
# coding: utf-8

# Paint
"""
Which circle?

Predict the result.
Try another colour.

What changed?
"""
from manim import *
`;
  const expected = {
    title: "Which circle?", line: 5,
    instructions: "Predict the result.\nTry another colour.\n\nWhat changed?",
  };
  assert.deepEqual(docstring(source), expected);
  assert.deepEqual(docstring("\uFEFF" + source.replaceAll("\n", "\r\n")), expected);
});

test("plain strings, including a title without instructions", () => {
  for (const literal of ["'Title'", '"Title"', "'''Title'''", 'u"Title"', "r'''Title'''"]) {
    assert.deepEqual(docstring(literal + " # a comment\n"), { title: "Title", instructions: "", line: 1 });
  }
  assert.deepEqual(docstring('"""Title\n<a>text</a>"""'), { title: "Title", instructions: "<a>text</a>", line: 1 });
});

test("strings in other scopes and later statements aren't module docstrings", () => {
  for (const source of [
    'class Example(Scene):\n    """Class docstring"""',
    'def render():\n    """Function docstring"""',
    'from manim import *\n"after import"',
    '# "just a comment"\n',
    'title = "Title"',
  ]) assert.equal(docstring(source), null, source);
});

test("empty, unsupported, or unfinished strings have no title", () => {
  for (const source of [
    "", '"""  \n """', 'b"byte string"', 'f"{example}"', '"a" "b"', '"a" + "b"',
    '"unfinished\nimport manim', '"""unfinished', '"""' + "x".repeat(20000) + '"""',
  ]) assert.equal(docstring(source), null, source.slice(0, 40));
});
