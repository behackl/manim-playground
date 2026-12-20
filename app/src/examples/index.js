// The examples in the gallery, in order. The source is <id>.py next to this
// file, the thumbnail thumbnails/<id>.webp (pnpm thumbnails), taken at
// `thumbnailAt` (a fraction of the scene's duration; default near the end).
import starter from "./starter.py?raw";

const sources = import.meta.glob("./*.py", { query: "?raw", import: "default", eager: true });
const thumbnails = import.meta.glob("./thumbnails/*.webp", { query: "?url", import: "default", eager: true });

const LIST = [
  { id: "shapes_and_transforms", title: "Shapes and transforms", tag: "Basics",
    description: "Create, rotate and transform a square into a circle.", thumbnailAt: 0.45 },
  { id: "gradient_controls", title: "Gradient controls", tag: "Paint",
    description: "Change a gradient’s direction, opacity and color with the parameter controls." },
  { id: "text", title: "Text", tag: "Text",
    description: "Text with colored words, a slanted line and a counter." },
  { id: "equations", title: "Equations", tag: "Text",
    description: "Solve a quadratic step by step with TransformMatchingTex." },
  { id: "graph_with_an_updater", title: "Graph with an updater", tag: "Basics",
    description: "A damped wave on axes that moves with a ValueTracker.", thumbnailAt: 0.6 },
  { id: "3d_surface", title: "3D surface", tag: "3D",
    description: "A lit surface with the camera rotating around it." },
  { id: "many_dots", title: "Many dots", tag: "Basics",
    description: "400 dots on a turning spiral, placed by one updater.", thumbnailAt: 0.5 },
  { id: "physics_balls_in_a_ring", title: "Balls in a ring", tag: "Physics",
    description: "Balls bounce in a springy ring until it cracks open.", thumbnailAt: 0.3 },
  { id: "interactive_throw_balls", title: "Throw balls", tag: "Interactive",
    description: "Drag to throw balls, g flips gravity, r clears." },
  { id: "interactive_drag_the_dot", title: "Drag the dot", tag: "Interactive",
    description: "Drag a dot on a plane; c changes its color." },
  { id: "interactive_orbit_a_surface", title: "Orbit a surface", tag: "Interactive",
    description: "Orbit, zoom and pan around a 3D surface." },
  { id: "interactive_follow_the_mouse", title: "Follow the mouse", tag: "Interactive",
    description: "A trail of dots that chases the pointer." },
];

export const EXAMPLES = LIST.map((example) => ({
  ...example,
  source: sources[`./${example.id}.py`],
  thumbnail: thumbnails[`./thumbnails/${example.id}.webp`] ?? null,
  interactive: example.tag === "Interactive",
}));

export const exampleById = (id) => EXAMPLES.find((example) => example.id === id);

export const STARTER = starter;
