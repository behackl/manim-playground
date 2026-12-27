r"""Solving a quadratic equation

Each line follows from the one above, and the note says how. The terms
that stay move down first, then the new ones appear.

*One step is a famous trick called completing the square. Which one,
and why does it help?*
"""

from manim import *

# Manim doesn't know algebra, so every term has a name in front: a term moves
# to the term with the same letter in the next line. Several letters collect
# several terms.
STEPS = [
    ("", "a: a | x: x^2 | p: + | b: b | y: x | q: + | c: c | =: = | z: 0"),
    (r"divide by $a$",
     r"x: x^2 | p: + | b: {b \over a} | y: x | q: + | c: {c \over a} | =: = | z: 0"),
    (r"subtract $\frac{c}{a}$",
     r"x: x^2 | p: + | b: {b \over a} | y: x | =: = | q: - | c: {c \over a}"),
    (r"add $\left(\frac{b}{2a}\right)^2$",
     r"x: x^2 | p: + | b: {b \over a} | y: x | r: + | s: {b^2 \over 4 a^2} | =: = | t: {b^2 \over 4 a^2} | q: - | c: {c \over a}"),
    (r"simplify both sides",
     r"xpbyrs: \left(x + {b \over 2 a}\right)^2 | =: = | tqc: {b^2 - 4 a c \over 4 a^2}"),
    (r"take the square root",
     r"x: x + {b \over 2 a} | =: = | m: \pm | t: {\sqrt{b^2 - 4 a c} \over 2 a}"),
    (r"subtract $\frac{b}{2a}$",
     r"x: x | =: = | mt: {- b \pm \sqrt{b^2 - 4 a c} \over 2 a}"),
]


class Equations(MovingCameraScene):
    def construct(self):
        lines, notes = [], []
        for note, line in STEPS:
            names, terms = zip(*[term.strip().split(": ", 1) for term in line.split(" | ")])
            tex = MathTex(*terms, font_size=40, tex_to_color_map={"a": BLUE, "b": TEAL, "c": PINK})
            lines.append(dict(zip(names, tex)))
            notes.append(Tex(note or "~", font_size=32, color=YELLOW))
        rows = VGroup(*[VGroup(*line.values()) for line in lines]).arrange(DOWN, buff=0.4)
        for row, line, note in zip(rows, lines, notes):
            row.shift((-1.2 - line["="].get_x()) * RIGHT)
            note.next_to([2.5, row.get_y(), 0], RIGHT, buff=0)

        # The camera follows the last two lines, and shows everything in the end.
        frame = self.camera.frame
        frame.set(width=10).move_to([0.5, rows[:2].get_y(), 0])
        self.play(Write(rows[0]))
        for k in range(1, len(lines)):
            self.wait(0.5)
            self.play(frame.animate.set_y(rows[k - 1:k + 1].get_y()), FadeIn(notes[k], shift=LEFT * 0.3))
            self.wait(0.3)
            self.step(lines[k - 1], lines[k])
            self.play(rows[k - 1].animate.set_opacity(0.45), notes[k].animate.set_opacity(0.45), run_time=0.5)
        self.play(Create(SurroundingRectangle(rows[-1], color=YELLOW, buff=0.15)))
        self.wait()
        self.play(
            frame.animate.set(height=rows.height + 1.2).move_to([0.7, rows.get_y(), 0]),
            *[mob.animate.set_opacity(1) for mob in (*rows, *notes[1:])], run_time=2,
        )
        self.wait(2)

    def step(self, above, below):
        stay, change = [], []
        for name, term in below.items():
            old = [part for other, part in above.items() if set(other) & set(name)]
            if len(old) == 1 and old[0].get_tex_string() == term.get_tex_string():
                # Terms that change sides go around the equals sign.
                left = [t.get_x() < line["="].get_x() for t, line in ((old[0], above), (term, below))]
                stay.append(ReplacementTransform(old[0].copy(), term, path_arc=0 if left[0] == left[1] else 1.5))
            elif old:
                old = VGroup(*old).copy()
                change += [FadeOut(old, target_position=term), FadeIn(term, target_position=old)]
            else:
                change.append(FadeIn(term, scale=0.5))
        if len(stay) > 1:
            self.play(*stay, run_time=1.2)
            stay = []
        self.play(*stay, *change, run_time=1.4)
