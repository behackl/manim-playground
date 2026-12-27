"""Searching a graph

Breadth-first search visits all neighbors first, then their neighbors, and so
on. So it finds the shortest way from the start to every node.

*Which node is farthest from the start? Pick another start and compare.*
"""

from manim import *

start = 1  # @slider(1, 12)


class BreadthFirst(Scene):
    def construct(self):
        # A small maze: 12 rooms in 3 rows, and the doors between them.
        edges = [(1, 2), (2, 3), (3, 4), (1, 5), (3, 7), (5, 6), (4, 8),
                 (5, 9), (7, 11), (9, 10), (10, 11), (8, 12)]
        rooms = {k: [2.2 * ((k - 1) % 4), -2.2 * ((k - 1) // 4), 0] for k in range(1, 13)}
        graph = Graph(
            list(rooms), edges, layout=rooms, labels=True,
            vertex_config={"radius": 0.32, "fill_color": GRAY_B},
            edge_config={"stroke_color": GRAY, "stroke_width": 4},
        ).move_to(LEFT)
        colors = color_gradient([YELLOW, ORANGE, PINK, PURPLE, BLUE], 9)
        steps = Text("Steps: 0", font_size=40).to_corner(UR)
        self.play(Create(graph), FadeIn(steps))

        seen, front, distance = {start}, [start], 0
        while front:
            self.remove(steps)
            steps = Text(f"Steps: {distance}", font_size=40).to_corner(UR)
            self.add(steps)
            self.play(*[graph[v].animate.set_fill(colors[distance], family=False) for v in front],
                      run_time=0.8)
            found = {}
            for v in front:
                for edge in edges:
                    for w in set(edge) - {v} if v in edge else ():
                        if w not in seen:
                            seen.add(w)
                            found[w] = edge
            if found:
                self.play(*[graph.edges[e].animate.set_stroke(colors[distance], 8)
                            for e in found.values()], run_time=0.6)
            front, distance = list(found), distance + 1
        self.wait()
