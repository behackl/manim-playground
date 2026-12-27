"""Stand-ins for the modules Pyodide has no build of, installed before
``import manim``: imports succeed, and using one says what is missing.

- ``quaternion``: a pure-numpy replacement (quaternion.py next to this file).
- ``av``, ``cairo``, ``manimpango``, ``pathops``, ``mapbox_earcut``,
  ``moderngl``, ``watchdog``, ``screeninfo``: placeholders; calling into them
  raises ``NotImplementedError`` (no video files, Cairo, Pango text, boolean
  operations, OpenGL or file watching in the browser).
- ``srt``: a minimal ``Subtitle`` (the run loop makes them for captions).
"""

from __future__ import annotations

import re
import sys
import types

_MISSING = {
    "av": "video and sound files",
    "cairo": "the Cairo renderer",
    "manimpango": "MarkupText (but Text works)",
    "pathops": "boolean operations such as Union and Difference",
    "mapbox_earcut": "earcut triangulation",
    "moderngl": "the OpenGL renderer",
    "moderngl_window": "the OpenGL renderer",
    "watchdog": "file watching",
    "watchdog.events": "file watching",
    "watchdog.observers": "file watching",
    "screeninfo": "screen information",
}


class _Unavailable:
    """Anything inside a missing module: attributes go on (``av.container.X``),
    subclassing and type hints work, and calling or using it raises.
    """

    def __init__(self, path: str, what: str) -> None:
        self._path, self._what = path, what

    def __getattr__(self, attribute: str) -> _Unavailable:
        if attribute.startswith("__"):
            raise AttributeError(attribute)
        return _Unavailable(f"{self._path}.{attribute}", self._what)

    def __call__(self, *args: object, **kwargs: object) -> object:
        raise NotImplementedError(
            f"{self._what} ({self._path}) is not available in the browser"
        )

    def __getitem__(self, item: object) -> _Unavailable:
        return self

    def __or__(self, other: object) -> object:
        return self

    __ror__ = __or__

    def __mro_entries__(self, bases: tuple) -> tuple:
        # ``class X(missing.Base)``: a plain base class.
        return (object,)


class _Missing(types.ModuleType):
    def __init__(self, name: str, what: str) -> None:
        super().__init__(name)
        self.__what = what
        self.__path__: list[str] = []

    def __getattr__(self, attribute: str) -> object:
        if attribute.startswith("__"):
            raise AttributeError(attribute)
        return _Unavailable(f"{self.__name__}.{attribute}", self.__what)


def install() -> None:
    for name, what in _MISSING.items():
        sys.modules.setdefault(name, _Missing(name, what))
    srt = types.ModuleType("srt")

    class Subtitle:
        def __init__(
            self, index: int, start: object, end: object, content: str
        ) -> None:
            self.index, self.start, self.end, self.content = index, start, end, content

    srt.Subtitle = Subtitle  # type: ignore[attr-defined]
    srt.compose = lambda subtitles: ""  # type: ignore[attr-defined]
    sys.modules.setdefault("srt", srt)


def install_text(font_files: list[str], family: str = "Inter") -> list[str]:
    """``Text`` laid out by manim-text (Rust: Parley and skrifa) from the given
    font files; Manim gets it wherever it uses ``Text`` (``Paragraph``, ``Code``
    and ``Table`` too). Returns the registered families.
    """
    import manim
    import manim.mobject.text.text_mobject as text_mobject
    from manim_text import mobject

    for path in font_files:
        add_font(path)
    mobject.DEFAULT_FONT = family
    original, replacement = text_mobject.Text, _text_class(mobject.Text)
    for name, module in list(sys.modules.items()):
        if name.split(".")[0] == "manim" and getattr(module, "Text", None) is original:
            module.Text = replacement  # type: ignore[attr-defined]
    assert manim.Text is replacement
    return sorted(_families)


_families: set[str] = set()


def add_font(path: str) -> None:
    """Makes a font file available to ``Text``."""
    from manim_text import mobject

    _families.update(mobject.register_font(path))


def _family(name: str) -> str:
    """The font to use for ``name``: there are only the registered ones."""
    if name in _families or not name:
        return name
    if re.search(r"mono|courier|consol|menlo|code|typewriter", name, re.IGNORECASE):
        return next((family for family in _families if "Mono" in family), "")
    return ""


def _text_class(base: type) -> type:
    """manim-text's ``Text`` with the arguments and attributes of Manim's."""
    from manim import Dot, VGroup
    from manim.constants import DEFAULT_FONT_SIZE

    class Text(base):  # type: ignore[misc, valid-type]
        def __init__(
            self,
            text: str,
            fill_opacity: float = 1.0,
            stroke_width: float = 0,
            *,
            font: str = "",
            font_size: float = DEFAULT_FONT_SIZE,
            line_spacing: float = -1,
            t2c: dict | None = None,
            t2f: dict | None = None,
            t2g: dict | None = None,
            t2s: dict | None = None,
            t2w: dict | None = None,
            gradient: object = None,
            tab_width: int = 4,
            height: float | None = None,
            width: float | None = None,
            should_center: bool = True,
            disable_ligatures: bool = False,
            warn_missing_font: bool = True,
            use_svg_cache: bool = False,
            **kwargs: object,
        ) -> None:
            t2c = kwargs.pop("text2color", t2c)
            t2f = kwargs.pop("text2font", t2f)
            t2g = kwargs.pop("text2gradient", t2g)
            t2s = kwargs.pop("text2slant", t2s)
            t2w = kwargs.pop("text2weight", t2w)
            self.original_text = text
            self.gradient = gradient
            self._font_size = float(font_size)
            super().__init__(
                text.replace("\t", " " * tab_width),
                font=_family(font),
                font_size=font_size,
                # Manim adds this many font sizes to a line. Pango counts them in
                # points, 3/4 of the pixels the font is measured in.
                line_spacing=0.75 * (1.3 if line_spacing == -1 else 1 + line_spacing),
                t2c=t2c,
                t2f={word: _family(name) for word, name in (t2f or {}).items()},
                t2s=t2s,
                t2w=t2w,
                ligatures=not disable_ligatures,
                **kwargs,
            )
            if gradient:
                VGroup(*self.glyphs).set_color_by_gradient(*gradient)
            for word, colors in (t2g or {}).items():
                self.get_parts_by_text(word).set_color_by_gradient(*colors)
            if fill_opacity != 1:
                self.set_fill(opacity=fill_opacity)
            if stroke_width:
                self.set_stroke(width=stroke_width)
            if height is not None:
                self.scale_to_fit_height(height)
            elif width is not None:
                self.scale_to_fit_width(width)
            self.initial_height = self.height
            self.chars = (
                VGroup(*self._characters())
                if disable_ligatures
                else VGroup(*self.glyphs)
            )

        def _characters(self) -> list:
            """One mobject per character, as Manim's ``disable_ligatures`` has
            it: a space is an invisible dot on the glyph before it."""
            at: dict[int, list] = {}
            for glyph in self.glyphs:
                at.setdefault(glyph.chars.start, []).append(glyph)
            characters: list = []
            last = self.glyphs[0].get_center() if self.glyphs else self.get_center()
            for index in range(len(self.text)):
                glyphs = at.get(index)
                if glyphs:
                    last = glyphs[-1].get_center()
                    characters.append(glyphs[0] if len(glyphs) == 1 else VGroup(*glyphs))
                else:
                    characters.append(Dot(last, radius=0, fill_opacity=0, stroke_opacity=0))
            return characters

        def __repr__(self) -> str:
            return f"Text({self.original_text!r})"

        @property
        def font_size(self) -> float:
            if not self.initial_height:
                return self._font_size
            return self.height / self.initial_height * self._font_size

        @font_size.setter
        def font_size(self, value: float) -> None:
            if value <= 0:
                raise ValueError("font_size must be greater than 0.")
            self.scale(value / self.font_size)

        @staticmethod
        def font_list() -> list[str]:
            return sorted(_families)

    Text.__qualname__ = "Text"
    return Text


# A sign that is a part of its own but doesn't add or subtract, as in "= -c".
_SIGN = re.compile(
    r"((?:^|[=<>(\[&,]|\\(?:leq?|geq?|neq?|approx|equiv|to|in))\s*(?:\{\}\})?\s*"
    r"\\cssId\{[^{}]*\}\{)\{\}\s*([-+]|\\pm|\\mp)\s*\{\}\}"
)
_CELL = "-cell-"


def _split_cells(expression: str, opening: re.Pattern, closing: re.Pattern) -> str:
    """Closes and reopens the parts of a ``MathTex`` at every ``&`` and ``\\\\``
    of its own alignment: TeX allows no group across cells. The pieces of part
    ``x`` get the ids ``x-cell-0``, ``x-cell-1``, ... (see ``_join_cells``).
    """
    token = re.compile(
        rf"(?P<open>{opening.pattern})|(?P<close>{closing.pattern})"
        r"|(?P<cell>\\\\(?:\s*\[[^\]]*\])?|&)|(?P<begin>\\begin\b|\\left\b|\{)"
        r"|(?P<end>\\end\b|\\right\b|\})|\\.",
        re.DOTALL,
    )
    parts: list[list[str]] = []  # the open parts: [id, cells so far]
    split: set[str] = set()
    pieces: list[str] = []
    depth = position = 0
    for match in token.finditer(expression):
        pieces.append(expression[position : match.start()])
        position = match.end()
        text = match.group()
        if match["open"]:
            parts.append([opening.match(text).group(1), 0])  # type: ignore[union-attr, list-item]
        elif match["close"]:
            parts.pop()
        # The braces of \begin{...} and \end{...} cancel out.
        elif match["begin"]:
            depth += 1
        elif match["end"]:
            depth -= 1
        elif match["cell"] and depth == 0 and parts:
            before = r"\special{dvisvgm:raw </g>}" * len(parts)
            after = ""
            for part in parts:
                part[1] += 1  # type: ignore[operator]
                split.add(part[0])
                after += rf"\special{{dvisvgm:raw <g id='{part[0]}{_CELL}{part[1]}'>}}"
            text = before + text + after
        pieces.append(text)
    pieces.append(expression[position:])
    result = "".join(pieces)
    for part in split:
        result = result.replace(f"<g id='{part}'>", f"<g id='{part}{_CELL}0'>")
    return result


def _join_cells(svg: str) -> str:
    """Collects the pieces of each part from the cells of the table into one
    ``<g>``, as LaTeX's SVGs have it, with the transforms they had there."""
    import xml.etree.ElementTree as ET

    namespace = "http://www.w3.org/2000/svg"
    ET.register_namespace("", namespace)
    root = ET.fromstring(svg)
    parts: dict[str, ET.Element] = {}

    def collect(element: ET.Element, transforms: str) -> None:
        for child in list(element):
            name, cell, _ = (child.get("id") or "").partition(_CELL)
            inside = f"{transforms} {child.get('transform', '')}".strip()
            if cell:
                element.remove(child)
                del child.attrib["id"]
                child.set("transform", inside)
                part = parts.setdefault(name, ET.Element(f"{{{namespace}}}g", {"id": name}))
                part.append(child)
            else:
                collect(child, inside)

    collect(root, "")
    root.extend(parts.values())
    return ET.tostring(root, encoding="unicode")


def install_math(tex_to_svg: object, scale: float = 1 / 100.5) -> None:
    """``MathTex`` and ``Tex`` typeset by MathJax instead of LaTeX.

    ``tex_to_svg(tex, display)`` returns MathJax's SVG for ``tex`` (in a page,
    JavaScript's ``MathJax.tex2svg``). The groups ``MathTex`` marks for its
    parts (``\\special{dvisvgm:raw <g id=...>}``) become ``\\cssId{...}{...}``,
    which MathJax writes as ``<g id=...>``, so parts, ``tex_to_color_map`` and
    ``TransformMatchingTex`` work as with LaTeX. ``scale`` turns MathJax's
    units (1000 per em) into the points of dvisvgm's SVGs, which manim sizes
    ``MathTex`` from (measured: within 1% for most expressions).
    """
    import hashlib
    from pathlib import Path

    from manim import config
    import manim.mobject.text.tex_mobject as tex_mobject
    import manim.utils.tex_file_writing as tex_file_writing

    open_group = re.compile(r"\\special\{dvisvgm:raw <g id='([^']+)'>\}")
    close_group = re.compile(r"\\special\{dvisvgm:raw </g>\}")
    view_box = re.compile(r'viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"')

    def tex_to_svg_file(
        expression: str, environment: str | None = None, tex_template: object = None
    ) -> Path:
        expression = _split_cells(expression, open_group, close_group)
        # ``{}`` around the content: MathJax sets a \cssId like a group in
        # braces, where a "+" alone would lose the space around it. And it keeps
        # only the inner id of a \cssId whose whole content is another one.
        tex = close_group.sub("{}}", open_group.sub(r"\\cssId{\1}{{}", expression))
        tex = _SIGN.sub(r"\1{\2}}", tex)
        if environment in (None, "center"):
            # Tex: text with $...$ math (MathJax's textmacros).
            tex = rf"\text{{{tex}}}"
        else:
            tex = rf"\begin{{{environment}}}{tex}\end{{{environment}}}"
        directory = Path(config.get_dir("tex_dir"))
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / (hashlib.sha256(tex.encode()).hexdigest()[:16] + ".svg")
        if path.exists():
            return path
        svg = str(tex_to_svg(tex, True))
        if "merror" in svg or "data-mjx-error" in svg:
            message = re.search(r'data-mjx-error="([^"]*)"', svg)
            raise ValueError(
                "MathJax could not typeset "
                f"{expression!r}: {message.group(1) if message else 'error'}"
            )
        # Empty <text> elements MathJax adds for alignment, and its size in ex:
        # manim sizes the result from the viewBox in em units.
        svg = re.sub(r"<text[^>]*>\s*</text>", "", svg)
        box = view_box.search(svg)
        if box is not None:
            x, y, width, height = (float(box.group(i)) * scale for i in range(1, 5))
            svg = view_box.sub(f'viewBox="{x} {y} {width} {height}"', svg, count=1)
            svg = re.sub(r' (width|height)="[^"]*ex"', "", svg, count=2)
            head = svg.index(">", svg.index("<svg")) + 1
            svg = f'{svg[:head]}<g transform="scale({scale})">{svg[head:]}'
            svg = svg.replace("</svg>", "</g></svg>")
        if "xmlns=" not in svg[:200]:
            svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"', 1)
        if _CELL in svg:
            svg = _join_cells(svg)
        path.write_text(svg)
        return path

    tex_file_writing.tex_to_svg_file = tex_to_svg_file
    tex_mobject.tex_to_svg_file = tex_to_svg_file
