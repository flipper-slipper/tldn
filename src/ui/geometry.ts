// Pure 90-degree edge routing. Labels are positioned separately in screen space, so paths
// remain continuous and the arrowhead is never hidden by the label.
import type { ComputedView, ViewEdge } from '../engine/types';

/** Straight arrows from box edge to box edge (the layout's curves wander), and where each label
 *  sits. Arrows between the same two boxes are spread apart so they don't overlap. */
/** Note: Change in this code segment with the arrows now following the 90 degree angle following industry standards of lining*/
export function routeEdges(view: ComputedView): Map<string, { d: string; mid: { x: number; y: number }; vertical: boolean }> {
  const byId = new Map(view.nodes.map((n) => [n.id, n]));
  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const pairs = new Map<string, ViewEdge[]>();
  for (const e of view.edges) pairs.set(pairKey(e.from, e.to), [...(pairs.get(pairKey(e.from, e.to)) ?? []), e]);
  const out = new Map<string, { d: string; mid: { x: number; y: number }; vertical: boolean }>();

  for (const e of view.edges) {
    const a = byId.get(e.from), b = byId.get(e.to);
    if (!a || !b) continue;
    const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const group = pairs.get(pairKey(e.from, e.to))!;

    // First Change: Allowing for multiple connections on boxes
    const off = (group.indexOf(e) - (group.length - 1) / 2) * 22;
    const horizontal = Math.abs(cb.x - ca.x) >= Math.abs(cb.y - ca.y)

    // Making a replacemnt of diagonal paths with horizontal and vertical segments to follow the industry standards.
    const points = horizontal
      ? [
          { x: cb.x >= ca.x ? a.x + a.w : a.x, y: ca.y },
          { x: (ca.x + cb.x) / 2 + off, y: ca.y },
          { x: (ca.x + cb.x) / 2 + off, y: cb.y },
          { x: cb.x >= ca.x ? b.x : b.x + b.w, y: cb.y }
        ]
      : [
          { x: ca.x, y: cb.y >= ca.y ? a.y + a.h : a.y },
          { x: ca.x, y: (ca.y + cb.y) / 2 + off },
          { x: cb.x, y: (ca.y + cb.y) / 2 + off },
          { x: cb.x, y: cb.y >= ca.y ? b.y : b.y + b.h }
        ];

    //Find the longest straight segment for the relationship label.
    let best = 0, bestLength = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const length = Math.abs(points[i + 1].x - points[i].x) + Math.abs(points[i + 1].y - points[i].y);
      if (length > bestLength) { best = i; bestLength = length; }
    }

    const p = points[best], q = points[best + 1];
    const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };

    // Keep the arrow continuous all the way to its destination. Labels are screen-space callouts,
    // offset from this midpoint, so long descriptions never erase the arrow or its head.
    const path = points.map((pt, i) => `${i ? 'L' : 'M'}${pt.x},${pt.y}`).join(' ');
    out.set(e.id, { d: path, mid, vertical: p.x === q.x });
  }
  return out;
}

