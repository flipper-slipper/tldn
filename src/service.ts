// Tool handlers shared by the MCP server and the dev page. Each takes the repo root.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Model, emptyModel } from './model/schema';
import { applyOps } from './model/ops';
import { repoReader } from './model/validate';
import { coverage, coverageWarning, expandRef, lineCoverage } from './model/coverage';
import { readback } from './model/readback';
import { sourceText, findDeclarationLine, declarationEnd } from './model/source';
import { loadModel, loadProposal, saveModel, saveProposal } from './model/store';
import { computeViews } from './engine/likec4';
import { readMapInsights, writeMapInsights, clearMapInsights } from './model/insights';
import type { Views } from './engine/types';

export function resolveRoot(p?: string): string {
  const root = path.resolve(p || process.env.VIBEBLOCKS_ROOT || process.cwd());
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`"${root}" is not a folder. Pass the project folder as "path".`);
  return root;
}

export function getModel(root: string) {
  const l = loadModel(root);
  if (!l) return { exists: false, root, note: 'No model yet. Read the code, then call update_model with the full set of ops (see get_guide).' };
  const warnings = l.model ? withCoverage(root, l.model, l.warnings) : l.warnings;
  return { exists: true, root, model: l.model ?? l.raw, errors: l.errors, warnings, proposal: loadProposal(root) };
}

export function updateModel(root: string, ops: unknown[]) {
  const l = loadModel(root);
  if (l && !l.model) return { saved: false, errors: l.errors, note: 'model.yaml is invalid; fix it by hand or delete it, then try again.' };
  const base = l?.model ?? emptyModel(slug(path.basename(root)), path.basename(root));
  const r = applyOps(base, ops, repoReader(root));
  if (r.errors.length || !r.model) return { saved: false, errors: r.errors, note: 'Nothing was saved. Fix every error and send the whole batch again.' };
  saveModel(root, r.model);
  invalidate(root);
  return { saved: true, applied: r.applied, warnings: withCoverage(root, r.model, r.warnings), map: readback(r.model) };
}

export function proposeChange(root: string, summary: string, ops: unknown[]) {
  const l = loadModel(root);
  if (!l?.model) return { saved: false, errors: [{ path: 'model', message: 'There is no valid model to propose a change to. Draw it first with update_model.' }] };
  // code for the proposal does not exist yet, so only structure is checked here
  const r = applyOps(l.model, ops, null);
  if (r.errors.length) return { saved: false, errors: r.errors };
  saveProposal(root, { summary, ops, created: new Date().toISOString() });
  invalidate(root);
  return { saved: true, warnings: r.warnings, note: 'Shown dashed on the diagram. Wait for the user to approve before editing code.' };
}

export function applyProposal(root: string) {
  const p = loadProposal(root);
  if (!p) return { saved: false, errors: [{ path: 'proposal', message: 'There is no open proposal.' }] };
  const r = updateModel(root, p.ops);
  if (r.saved) { saveProposal(root, null); invalidate(root); }
  return r;
}

export function discardProposal(root: string) {
  saveProposal(root, null);
  invalidate(root);
  return { discarded: true };
}

function withCoverage<T>(root: string, m: Model, warnings: T[]): (T | { path: string; message: string })[] {
  const w = coverageWarning(coverage(root, m));
  return w ? [...warnings, w] : warnings;
}

/** What show_map tells the agent: a line about where, then the readback. */
export function mapSummary(root: string): string | null {
  const l = loadModel(root);
  if (!l?.model) return null;
  const p = loadProposal(root);
  return [
    `Showing the C4 map of ${l.model.system.name} (${root}).`,
    readback(l.model),
    p ? `Open proposal (drawn dashed): ${p.summary}` : '',
    l.errors.length ? `The model has ${l.errors.length} errors; call get_model.` : '',
  ].filter(Boolean).join('\n');
}

// ---- views, cached until the model or proposal changes
const cache = new Map<string, { stamp: string; views: Promise<Views> }>();
const invalidate = (root: string) => cache.delete(root);

export async function getViews(root: string): Promise<Views & { errors?: unknown[] } | { empty: true; root: string; errors?: unknown[] }> {
  const l = loadModel(root);
  if (!l) return { empty: true, root };
  if (!l.model) return { empty: true, root, errors: l.errors };
  const p = loadProposal(root);
  const stamp = JSON.stringify([l.model, p]);
  let hit = cache.get(root);
  if (!hit || hit.stamp !== stamp) {
    let proposed: { model: any; summary: string } | undefined;
    if (p) {
      const r = applyOps(l.model, p.ops, null);
      if (r.model) proposed = { model: r.model, summary: p.summary };
    }
    hit = { stamp, views: computeViews(l.model, proposed).then((v) => ({ ...v, model: withFiles(root, v.model), proposal: p && proposed ? { summary: proposed.summary, version: p.created } : undefined })) };
    cache.set(root, hit);
  }
  const current = await hit.views;
  const nodeIds = new Set(current.views.flatMap((v) => v.nodes.map((n) => n.id)));
  const edgeIds = new Set(current.views.flatMap((v) => v.edges.map((e) => e.id)));
  const insights = readMapInsights(root).filter((i) => (i.target.type === 'node' ? nodeIds : edgeIds).has(i.target.id));
  // Not cached with the views: the code can change while the model stays the same.
  let cov: ReturnType<typeof lineCoverage> | undefined;
  try { cov = lineCoverage(root, l.model); } catch { cov = undefined; }
  return { ...current, insights, coverage: cov };
}

/** The model the map gets: folder refs ("dir/") replaced by the files in them, so the Code level can open each one. */
function withFiles(root: string, m: Model): Model {
  const out = structuredClone(m);
  for (const c of out.containers) for (const k of c.components) k.code = k.code.flatMap((r) => (r.file.endsWith('/') ? expandRef(root, r.file).map((file) => ({ file })) : [r]));
  return out;
}

/** A file's text plus the line range of a symbol in it, for the Code level. */
/** What the map would ask the server for, computed up front. show_map sends it to the map in the
 *  result's _meta (not shown to the agent), for hosts where the map can't call tools back. */
export async function mapSnapshot(root: string, budget = 1_500_000) {
  const views = await getViews(root);
  const code: Record<string, ReturnType<typeof readCode>> = {};
  const model = 'model' in views ? views.model : null;
  for (const comp of model?.containers.flatMap((c) => c.components) ?? []) {
    for (const ref of comp.code) {
      const key = codeKey(ref.file, ref.symbol);
      if (key in code) continue;
      const r = readCode(root, ref.file, ref.symbol);
      const size = r.text?.length ?? 0;
      if (size > budget) continue;
      budget -= size;
      code[key] = r;
    }
  }
  return { get_views: views, read_code: code };
}

export const codeKey = (file: string, symbol?: string) => `${file}#${symbol ?? ''}`;

export function readCode(root: string, file: string, symbol?: string) {
  // Check the real path and source text, not a loose substring match; source links must
  // not open a wrong function because its name happens to appear in a comment or string.
  const text = sourceText(root, file);
  if (text === null) return { file, text: '', error: `The source file "${file}" is missing or cannot be read. Check its location and update the map reference.` };
  if (!symbol) return { file, text };
  const start = findDeclarationLine(text, symbol);
  if (start < 0) return { file, text, error: `The symbol "${symbol}" is not declared in "${file}". This reference needs updating.`, start: undefined, end: undefined };
  return { file, text, start: start + 1, end: declarationEnd(text, start) + 1 };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/^(\d)/, 's$1') || 'system';

/** Save review annotations for a CLI or browser agent, then auto-display them on the open map. */
export async function setMapInsights(root: string, items: unknown) {
  const views = await getViews(root);
  if (!('model' in views)) return { saved: false, error: 'Draw an architecture map first.' };
  return writeMapInsights(root, views.model, views.views, items);
}
export { clearMapInsights };
