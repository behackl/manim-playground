"""The parts of an aligned MathTex, across the cells MathJax puts them in.

Needs only app/py: PYTHONPATH=app/py python -m pytest tests/test_browser_shims.py
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET

import browser_shims

OPEN = re.compile(r"\\special\{dvisvgm:raw <g id='([^']+)'>\}")
CLOSE = re.compile(r"\\special\{dvisvgm:raw </g>\}")


def part(name, tex):
    return rf"\special{{dvisvgm:raw <g id='{name}'>}}{tex}\special{{dvisvgm:raw </g>}}"


def split(tex):
    """The result with groups as ``<name|...>``, to read."""
    result = browser_shims._split_cells(tex, OPEN, CLOSE)
    return CLOSE.sub(">", OPEN.sub(r"<\1|", result))


def test_parts_close_at_the_cells_of_their_own_alignment():
    assert split(part("a", r"x &= y \\ z")) == r"<a-cell-0|x >&<a-cell-1|= y >\\<a-cell-2| z>"
    assert split(part("a", "x") + part("b", "&= y")) == "<a|x><b-cell-0|>&<b-cell-1|= y>"
    assert split(part("a", r"x \\[1em] y")) == r"<a-cell-0|x >\\[1em]<a-cell-1| y>"


def test_other_ampersands_and_line_breaks_stay():
    for tex in (
        r"\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}",
        r"\text{a \& b}",
        r"\left( \begin{array}{cc} a & b \end{array} \right)",
        r"{a & b}",
    ):
        assert split(part("a", tex)) == f"<a|{tex}>"


def test_nested_parts():
    tex = part("a", "x " + part("s", "y") + " & z")
    assert split(tex) == "<a-cell-0|x <s|y> >&<a-cell-1| z>"


def test_the_pieces_of_a_part_come_together_where_they_were():
    svg = """<svg xmlns="http://www.w3.org/2000/svg"><g transform="scale(2)">
      <g transform="translate(1,0)"><g id="a-cell-0"><path d="M0 0"/></g></g>
      <g transform="translate(5,0)"><g id="a-cell-1" transform="scale(3)"><path d="M1 1"/><g id="s"/></g></g>
      <g id="b"><path d="M2 2"/></g></g></svg>"""
    root = ET.fromstring(browser_shims._join_cells(svg))
    groups = {g.get("id"): g for g in root.iter("{http://www.w3.org/2000/svg}g") if g.get("id")}
    assert set(groups) == {"a", "b", "s"}
    assert [g.get("transform") for g in groups["a"]] == [
        "scale(2) translate(1,0)",
        "scale(2) translate(5,0) scale(3)",
    ]
    assert groups["s"] in list(groups["a"][1])


def signs(*parts):
    """The parts as ``install_math`` hands them to MathJax: which signs of their
    own lose the space around them."""
    tex = "".join(rf"\cssId{{u{i}}}{{{{}}{p} {{}}}}" for i, p in enumerate(parts))
    return [
        bool(re.search(rf"\\cssId\{{u{i}\}}\{{\{{[-+\\]", browser_shims._SIGN.sub(r"\1{\2}}", tex)))
        for i in range(len(parts))
    ]


def test_a_leading_sign_has_no_space_around_it():
    assert signs("x", "=", "-", "c") == [False, False, True, False]
    assert signs("-", "a", "+", "b") == [True, False, False, False]
    assert signs("(", "-", "a", ")", r"\pm", "b") == [False, True, False, False, False, False]
    assert signs("a", r"\le", "+", "b") == [False, False, True, False]
    assert signs("4", "+", "5") == [False, False, False]
