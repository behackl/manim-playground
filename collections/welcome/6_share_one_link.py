"""Share it with one link

Open your collection, press **Share**, then **Publish with GitHub**.
You get one link that opens all your scenes, in order.

- **Readers need no account.** They can run and change everything.
  Your original stays as it is.
- **The link stays the same** when you publish changes later.
- **The scenes are yours:** they are saved as a gist in your GitHub
  account. It is unlisted, but anyone with the link can read it.

This collection is shared in just this way.
For a single scene it's even quicker: **Share**, then **Copy link**.

What will you show the world?
"""

from manim import *

readers = 8  # @slider(3, 14, label="People you send it to")


class OneLink(Scene):
    def construct(self):
        cards = VGroup(*[
            RoundedRectangle(width=1.5, height=1.0, corner_radius=0.1)
            .set_fill(color, opacity=0.9).set_stroke(WHITE, 2)
            for color in (BLUE, TEAL, YELLOW, ORANGE)
        ]).arrange(RIGHT, buff=0.3)
        self.play(LaggedStart(*[GrowFromCenter(card) for card in cards], lag_ratio=0.15))

        link = RoundedRectangle(width=3.0, height=1.0, corner_radius=0.5)
        link.set_fill(BLUE_E, opacity=1).set_stroke(WHITE, 3)
        name = Text("one link", font_size=34)
        self.play(*[card.animate.move_to(ORIGIN).scale(0.4) for card in cards])
        self.play(FadeOut(cards), GrowFromCenter(link), FadeIn(name))

        spots = [
            np.array([5.2 * np.cos(a), 2.9 * np.sin(a), 0])
            for a in np.linspace(0, TAU, readers, endpoint=False) + PI / 2
        ]
        people = VGroup(*[
            Dot(spot, radius=0.24, color=color)
            for spot, color in zip(spots, color_gradient([YELLOW, ORANGE, PINK, TEAL], readers))
        ])
        lines = VGroup(*[Line(ORIGIN, spot, color=GRAY, stroke_width=3) for spot in spots])
        lines.set_z_index(-1)
        self.play(
            LaggedStart(*[Create(line) for line in lines], lag_ratio=0.08),
            LaggedStart(*[GrowFromCenter(dot) for dot in people], lag_ratio=0.08),
            run_time=2,
        )
        self.play(Indicate(people, scale_factor=1.15, color=WHITE))
        self.wait()
