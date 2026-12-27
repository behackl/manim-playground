from manim import *


class Equations(Scene):
    def construct(self):
        # Solving a quadratic: TransformMatchingTex moves the parts both
        # equations share (the same TeX) and fades the others.
        steps = [
            MathTex(*parts, tex_to_color_map={"a": BLUE, "b": TEAL, "c": PINK}, font_size=62)
            for parts in (
                ["a", "x^2", "+", "b", "x", "+", "c", "=", "0"],
                # {b \over a} is \frac{b}{a}. But the name "\frac" has an a and
                # a c in it, and the color map would look inside.
                ["x^2", "+", r"{b \over a}", "x", "+", r"{c \over a}", "=", "0"],
                ["x^2", "+", r"{b \over a}", "x", "=", "-", r"{c \over a}"],
                [r"\left(x + {b \over 2 a}\right)^2", "=", r"{b^2 - 4 a c \over 4 a^2}"],
                ["x", "=", r"{- b \pm \sqrt{b^2 - 4 a c} \over 2 a}"],
            )
        ]
        title = Tex(r"Solving $ax^2 + bx + c = 0$").to_edge(UP)
        self.play(Write(title))
        self.play(Write(steps[0]))
        for before, after in zip(steps, steps[1:]):
            self.wait()
            self.play(TransformMatchingTex(before, after), run_time=1.5)
        self.play(Create(SurroundingRectangle(steps[-1], color=YELLOW, buff=0.25)))
        self.wait()
