// Agent-written architecture review notes, kept separate from the validated C4 model.
// A note always points to a real component or an edge in the computed diagram, never arbitrary HTML.
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ComputedView, MapInsight } from '../engine/types';
import type { Model } from './schema';

const INSIGHTS_PATH = '.vibeblocks/insights.json';
const fileAt = (root: string) => path.join(root, INSIGHTS_PATH);
const validId = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 150 && !/[\x00-\x1f]/.test(s);

export function readMapInsights(root: string): MapInsight[] {
  try {
    const p = fileAt(root);
    if (fs.statSync(p).size > 32_000) return [];
    const data: unknown = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (!Array.isArray(data)) return [];
    return data.slice(0, 8).filter((r): r is MapInsight =>
      !!r && typeof r === 'object' && validId(r.id) &&
      typeof r.title === 'string' && r.title.length <= 100 &&
      typeof r.detail === 'string' && r.detail.length <= 800 &&
      !!r.target && ['node', 'edge'].includes(r.target.type) && validId(r.target.id));
  } catch { return []; }
}

/** Replaces the current annotated walkthrough. Validation prevents phantom map targets. */
export function writeMapInsights(root: string, model: Model, views: ComputedView[], input: unknown): { saved: boolean; count?: number; error?: string } {
  if (!Array.isArray(input) || input.length > 8) return { saved: false, error: 'Provide up to 8 insights.' };
  const ids = new Set([model.system.id, ...model.people.map((p) => p.id), ...model.externals.map((e) => e.id), ...model.containers.flatMap((c) => [c.id, ...c.components.map((k) => k.id)])]);
  const edgeIds = new Set(views.flatMap((v) => v.edges.map((e) => e.id)));
  const valid: MapInsight[] = [];
  for (const [i, r] of input.entries()) {
    if (!r || typeof r !== 'object' || !r.target || !['node', 'edge'].includes(r.target.type) || !validId(r.target.id))
      return { saved: false, error: `Insight ${i + 1} needs a valid target {type: node|edge, id}.` };
    const targetId = r.target.id as string;
    if (!(r.target.type === 'node' ? ids : edgeIds).has(targetId))
      return { saved: false, error: `Insight ${i + 1} points to ${targetId}, which is not in the current architecture. Use get_model/get_views first.` };
    if (typeof r.title !== 'string' || !r.title.trim() || r.title.length > 100 || typeof r.detail !== 'string' || !r.detail.trim() || r.detail.length > 800)
      return { saved: false, error: `Insight ${i + 1} needs a title (1-100 characters) and an explanation (1-800 characters).` };
    valid.push({ id: `review-${i + 1}`, title: r.title.trim(), detail: r.detail.trim(), target: { type: r.target.type, id: targetId } });
  }
  const p = fileAt(root);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const temp = path.join(path.dirname(p), `.insights-${process.pid}-${Date.now()}.tmp`);
  try {
    fs.writeFileSync(temp, JSON.stringify(valid, null, 2) + '\n', { flag: 'wx' });
    fs.renameSync(temp, p);
  } finally { try { fs.rmSync(temp, { force: true }); } catch { /* already moved */ } }
  return { saved: true, count: valid.length };
}

export function clearMapInsights(root: string) {
  fs.rmSync(fileAt(root), { force: true });
  return { cleared: true };
}
