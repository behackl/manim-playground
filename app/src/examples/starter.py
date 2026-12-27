from manim import *

# Your scene. Edit it and press Render (Ctrl/⌘ + Enter),
# or start from one of the examples.
class MyScene(Scene):
    def construct(self):
        circle = Circle(color=BLUE, fill_opacity=0.5)
        square = Square(color=ORANGE, fill_opacity=0.5)
        self.play(Create(circle))
        self.play(Transform(circle, square))
        self.play(circle.animate.rotate(PI / 4).scale(1.5))
        self.wait()
