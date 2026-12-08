from manim import *

class Hello(Scene):
    def construct(self):
        title = Text("manim in the browser", font_size=64,
                     t2c={"manim": BLUE, "browser": PINK})
        sub = Text("text by Parley + skrifa, drawn by wgpu",
                   font_size=30, slant=ITALIC).next_to(title, DOWN)
        self.play(Write(title))
        self.play(FadeIn(sub, shift=UP * 0.3))
        # Indexing is by characters of the text, ligatures included.
        self.play(title[0:5].animate.set_color(YELLOW))
        counter = Text("0", font_size=96).to_edge(DOWN)
        self.add(counter)
        for n in range(1, 16):
            self.play(Transform(counter, Text(str(n * n), font_size=96).to_edge(DOWN)),
                      run_time=0.12)
        self.wait()
