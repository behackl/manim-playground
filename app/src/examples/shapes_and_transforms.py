from manim import *

class Shapes(Scene):
    def construct(self):
        square = Square(side_length=2.5, fill_opacity=0.9).set_fill([BLUE, TEAL])
        circle = Circle(radius=1.4, color=PINK, fill_opacity=0.6)
        self.play(Create(square))
        self.play(square.animate.rotate(PI / 4).shift(LEFT * 2))
        self.play(Transform(square, circle))
        self.play(square.animate.set_fill(ORANGE).scale(0.6).shift(RIGHT * 4))
        self.wait()
