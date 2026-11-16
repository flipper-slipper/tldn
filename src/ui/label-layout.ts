/**
 * Screen-space placement for connection captions. Captions are intentionally progressive:
 * an overview shows the topology, while a closer zoom reveals short relationship phrases.
 * Every candidate is collision-checked against actual visible nodes and placed captions.
 */
import type { ComputedView } from '../engine/types';

type Point = { x: number; y: number };
type Route = { mid: Point; vertical: boolean };
type Camera = { x: number; y: number; s: number };
type Rect = { x: number; y: number; w: number; h: number };

const LABEL_ZOOM_THRESHOLD = 0.92;
const MARGIN = 12;
const GAP = 7;
const EST_CHAR_WIDTH = 7.2;
const LABEL_HEIGHT = 28;

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w + GAP && a.x + a.w + GAP > b.x
    && a.y < b.y + b.h + GAP && a.y + a.h + GAP > b.y;
}

export function positionEdgeLabels(
  view: ComputedView,
  routes: Map<string, Route>,
  camera: Camera,
  viewport: { w: number; h: number },
  reserved: Rect[] = [],
): Map<string, Point> {
  const positions = new Map<string, Point>();
  if (camera.s < LABEL_ZOOM_THRESHOLD || viewport.w < 280 || viewport.h < 200) return positions;

  // Frames contain the whole subdiagram and are not obstacles for their children.
  const occupied: Rect[] = [
    ...reserved,
    ...view.nodes.filter((n) => !n.frame).map((n) => ({
      x: camera.x + n.x * camera.s,
      y: camera.y + n.y * camera.s,
      w: n.w * camera.s,
      h: n.h * camera.s,
    })),
    // The frame itself contains other nodes; reserve only its visible heading.
    ...view.nodes.filter((n) => n.frame).map((n) => ({
      x: camera.x + (n.x + 12) * camera.s,
      y: camera.y + (n.y + 6) * camera.s,
      w: Math.max(80, n.name.length * 12) * camera.s,
      h: 36 * camera.s,
    })),
  ];

  for (const edge of view.edges) {
    const route = routes.get(edge.id);
    if (!route) continue;
    const x = camera.x + route.mid.x * camera.s;
    const y = camera.y + route.mid.y * camera.s;
    if (x < -150 || x > viewport.w + 150 || y < -80 || y > viewport.h + 80) continue;

    const length = Math.min(23, edge.label.length);
    const w = Math.min(172, Math.max(54, length * EST_CHAR_WIDTH + 18));
    const h = LABEL_HEIGHT;
    const options = route.vertical
      ? [
          { x: x + 20 + w / 2, y }, { x: x - 20 - w / 2, y },
          { x, y: y - 23 }, { x, y: y + 23 },
        ]
      : [
          { x, y: y - 22 }, { x, y: y + 22 },
          { x: x + 18 + w / 2, y }, { x: x - 18 - w / 2, y },
        ];

    const candidate = options.find((p) => {
      const rect = { x: p.x - w / 2, y: p.y - h / 2, w, h };
      return rect.x >= MARGIN && rect.y >= MARGIN
        && rect.x + rect.w <= viewport.w - MARGIN
        && rect.y + rect.h <= viewport.h - MARGIN
        && !occupied.some((other) => intersects(rect, other));
    });
    if (!candidate) continue;
    positions.set(edge.id, candidate);
    occupied.push({ x: candidate.x - w / 2, y: candidate.y - h / 2, w, h });
  }
  return positions;
}
