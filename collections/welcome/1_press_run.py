"""Press Run

This is a Manim scene: a bit of Python that describes an animation.
Press **Run** to build and play it.

Then make it yours:

- Change `BLUE` to `PINK`, or `Square()` to `Star()`.
- Press **Run** again, or tick **Run on change**.
- Drag the timeline below the preview to look at any moment.
"""

from manim import *


class PressRun(Scene):
    def construct(self):
        shape = Square().scale(1.6).set_fill(BLUE, opacity=0.6).set_stroke(WHITE)
        circle = Circle().scale(1.7).set_fill(TEAL, opacity=0.6).set_stroke(WHITE)
        hello = Text("Hello!", font_size=60)

        self.play(Create(shape))
        self.play(shape.animate.rotate(PI / 4))
        self.play(Transform(shape, circle))
        self.play(Write(hello))
        self.wait()
