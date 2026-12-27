"""Press Render

This is a Manim scene: a bit of Python that describes an animation.
Press **Render** to turn it into a film.

Then make it yours:

- Change `BLUE` to `PINK`, or `Square()` to `Star()`.
- Press **Render** again, or tick **Render on change**.
- Drag the timeline below the preview to look at any moment.
"""

from manim import *


class PressRender(Scene):
    def construct(self):
        shape = Square().scale(1.6).set_fill(BLUE, opacity=0.6).set_stroke(WHITE)
        circle = Circle().scale(1.7).set_fill(TEAL, opacity=0.6).set_stroke(WHITE)
        hello = Text("Hello!", font_size=60)

        self.play(Create(shape))
        self.play(shape.animate.rotate(PI / 4))
        self.play(Transform(shape, circle))
        self.play(Write(hello))
        self.wait()
