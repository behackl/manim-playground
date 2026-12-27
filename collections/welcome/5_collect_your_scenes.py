r"""Collect your scenes

A collection puts scenes in order, for a lesson, a talk or a puzzle.
You are reading one right now. To make your own:

1. Choose **New**, then **Collection**, and give it a name.
2. Add new scenes, ones you already have, or examples.
3. Sort them with the arrows and write a description.

Text like this comes from the top of the scene's code: put it between
triple quotes. The first line is the title. You can use *Markdown*
and formulas like $e^{i\pi} + 1 = 0$.
"""

from manim import *


class Collect(Scene):
    def construct(self):
        shapes = [Circle(), Square(), Triangle(), Star()]
        colors = [BLUE, TEAL, YELLOW, ORANGE]
        cards = VGroup(*[self.card(s, c) for s, c in zip(shapes, colors)])
        spots = [LEFT * 4.8 + RIGHT * 3.2 * i for i in range(4)]

        for card, place, turn in zip(cards, [UL, DR, UR, DL], [0.3, -0.2, -0.4, 0.2]):
            card.move_to(place * 1.9).rotate(turn)
        self.play(LaggedStart(*[FadeIn(card, scale=0.5) for card in cards], lag_ratio=0.2))
        self.wait(0.3)
        self.play(*[
            card.animate.rotate(-turn).move_to(spot)
            for card, turn, spot in zip(cards, [0.3, -0.2, -0.4, 0.2], spots)
        ], run_time=1.5)

        numbers = VGroup(*[
            Text(str(i + 1), font_size=36).next_to(card, DOWN) for i, card in enumerate(cards)
        ])
        self.play(LaggedStart(*[Write(number) for number in numbers], lag_ratio=0.2))
        frame = SurroundingRectangle(VGroup(cards, numbers), color=GRAY, buff=0.35, corner_radius=0.2)
        title = Text("My first lesson", font_size=44).next_to(frame, UP)
        self.play(Create(frame), Write(title))
        self.wait()

    def card(self, shape, color):
        shape.set_fill(color, opacity=0.8).set_stroke(width=0)
        shape.scale_to_fit_height(1.0)
        back = RoundedRectangle(width=2.6, height=1.8, corner_radius=0.15)
        return VGroup(back.set_fill("#222222", opacity=1).set_stroke(color, 3), shape.move_to(back))
