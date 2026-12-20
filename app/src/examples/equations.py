from manim import *

class Equations(Scene):
    def construct(self):
        # Solving a quadratic: TransformMatchingTex moves the parts both
        # equations share (the same TeX) and fades the others.
        steps = [
            MathTex("a", "x^2", "+", "b", "x", "+", "c", "=", "0"),
            MathTex("x^2", "+", r"\frac{b}{a}", "x", "+", r"\frac{c}{a}", "=", "0"),
            MathTex("x^2", "+", r"\frac{b}{a}", "x", "=", "-", r"\frac{c}{a}"),
            MathTex(r"\left(x + \frac{b}{2a}\right)^2", "=", r"\frac{b^2 - 4ac}{4a^2}"),
            MathTex("x", "=", r"\frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"),
        ]
        for step in steps:
            step.scale(1.3)
            for tex, color in {"a": BLUE, "b": TEAL, "c": PINK}.items():
                step.set_color_by_tex(tex, color)
        title = Tex(r"Solving $ax^2 + bx + c = 0$").to_edge(UP)
        self.play(Write(title))
        self.play(Write(steps[0]))
        for before, after in zip(steps, steps[1:]):
            self.wait(0.5)
            self.play(TransformMatchingTex(before, after), run_time=1.2)
        box = SurroundingRectangle(steps[-1], color=YELLOW, buff=0.25)
        self.play(Create(box))
        euler = MathTex(r"e^{i\pi} + 1 = 0", font_size=72).next_to(box, DOWN, buff=0.8)
        self.play(FadeIn(euler, shift=UP * 0.3), euler.animate.set_color(ORANGE))
        self.wait()
