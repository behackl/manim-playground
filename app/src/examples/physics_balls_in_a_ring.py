# Prototype: `physics` is a small 2D engine that only the playground has.
from manim import *
from physics import World

# Balls in a springy ring, simulated while the scene plays: every run is
# different. Hard hits flash, bend the ring and heat it up; once one spot
# has taken enough, the ring cracks open there and the balls fall out.
class BallsInARing(Scene):
    def construct(self):
        world = World(gravity=9.8 * DOWN, rate=300, hit_speed=0.8)
        n, radius = 120, 3.2
        angles = np.linspace(0, TAU, n, endpoint=False)
        z, v, damage = np.zeros(n), np.zeros(n), np.zeros(n)
        state = {"broken": None}
        ring = world.ring(radius=radius, segments=n)

        def rim():
            r = radius + z
            return np.c_[r * np.cos(angles), r * np.sin(angles)]

        def springs(world):
            # Every rim point is a damped spring, pulled by its neighbours.
            nonlocal z
            if state["broken"] is not None:
                # Once open, a draught pulls the balls towards the gap.
                world.velocity += world.dt * 3 * np.array([np.cos(state["broken"]), np.sin(state["broken"])])
            v[:] += world.dt * (-120 * z - 4 * v + 500 * (np.roll(z, 1) + np.roll(z, -1) - 2 * z))
            z = np.clip(z + world.dt * v, -0.6, 0.8)
            if state["broken"] is None:
                world.move_wall(ring, rim())

        def hit(h):
            if h.kind != "wall":
                return
            k = round(np.arctan2(h.point[1], h.point[0]) / TAU * n) % n
            spread = np.arange(-8, 9)
            cols = (k + spread) % n
            weights = np.exp(-0.5 * (spread / 3) ** 2)
            v[cols] += weights * h.speed * 0.25
            flash(h)
            if state["broken"] is None:
                damage[cols] += weights * 0.03 * max(0, h.speed - 3)
                if damage.max() >= 1:
                    # Open a gap around the most damaged point.
                    state["broken"] = angles[np.argmax(damage)]
                    off = np.abs((angles + PI / n - state["broken"] + PI) % TAU - PI)
                    world.remove_segments(ring, off > 0.35)

        world.on_step(springs)
        world.on_hit(hit)

        def draw():
            # Short pieces, each as hot as the damage where it is.
            p, pieces = rim(), VGroup()
            for s in range(0, n, 4):
                idx = [(s + j) % n for j in range(5)]
                if state["broken"] is not None and min(
                        abs((angles[i] - state["broken"] + PI) % TAU - PI) for i in idx) < 0.35:
                    continue
                piece = VMobject(stroke_width=8).set_points_smoothly([[*p[i], 0] for i in idx])
                piece.set_stroke(interpolate_color(ManimColor("#4C8294"), ORANGE, min(1, damage[idx[2]])))
                pieces.add(piece)
            return pieces
        self.add(always_redraw(draw))

        colors = [ORANGE, TEAL, PINK, YELLOW, PURPLE]
        for c in colors:
            r = np.random.uniform(0.2, 0.34)
            dot = Dot(radius=r, color=c).move_to([np.random.uniform(-1.5, 1.5), np.random.uniform(0, 2), 0])
            world.ball(dot, velocity=[np.random.uniform(-6, 6), np.random.uniform(-1, 4), 0],
                       mass=r * r, restitution=0.985)
            self.add(dot)

        flashes = VGroup()
        def flash(h):
            mark = Circle(radius=0.05, stroke_width=4, color=colors[h.ball])
            mark.move_to([*h.point, 0])
            mark.born, mark.strength = h.time, min(1.0, h.speed / 9)
            flashes.add(mark)
        def fade(group, dt):
            for mark in list(group):
                age = world.time - mark.born
                if age > 0.35:
                    group.remove(mark)
                else:
                    mark.width = 0.15 + 1.2 * age * mark.strength
                    mark.set_stroke(opacity=(1 - age / 0.35) ** 2 * mark.strength)
        flashes.add_updater(fade)
        self.add(flashes)

        world.attach(self)
        # As long as the simulation needs: until every ball has fallen out.
        self.wait_until(lambda: (world.position[:, 1] < -5).all(), max_time=20)
