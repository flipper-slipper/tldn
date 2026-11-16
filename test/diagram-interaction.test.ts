import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { ComputedView } from '../src/engine/types';
import type { Model } from '../src/model/schema';
import { routeEdges } from '../src/ui/geometry';
import { writeMapInsights, readMapInsights, clearMapInsights } from '../src/model/insights';

const view: ComputedView = {
  id: 'context', level: 'context', scope: null, title: 'Example', bounds: { x: 0, y: 0, w: 700, h: 350 },
  nodes: [
    { id: 'frontend', kind: 'system', name: 'Frontend', description: '', x: 20, y: 80, w: 180, h: 130, frame: false, stub: false, code: 0 },
    { id: 'backend', kind: 'external', name: 'Backend', description: '', x: 490, y: 80, w: 180, h: 130, frame: false, stub: false, code: 0 },
  ],
  edges: [{ id: 'front-to-back', from: 'frontend', to: 'backend', label: 'A very long relationship label that previously removed the visible arrow', points: [], relations: [] }],
};
const model = {
  version: 1, system: { id: 'frontend', name: 'Example', description: '' }, people: [],
  externals: [{ id: 'backend', name: 'Backend', description: '' }], containers: [], relationships: [],
} as Model;

test('long labels never cut the routed arrow in two', () => {
  const route = routeEdges(view).get('front-to-back');
  assert.ok(route);
  // One path with only M at the start and L segments to the end, no label-shaped break.
  assert.match(route.d, /^M\d+,\d+( L\d+,\d+){3}$/);
  assert.equal((route.d.match(/M/g) || []).length, 1);
  assert.match(route.d, /L490,145$/);
});

test('map insights attach only to real component or connection identifiers', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-map-insight-'));
  try {
    const valid = writeMapInsights(root, model, [view], [
      { title: 'Tight coupling', detail: 'The frontend always calls the backend for this flow.', target: { type: 'edge', id: 'front-to-back' } },
      { title: 'Simplify view', detail: 'Consider separating the entry screen.', target: { type: 'node', id: 'frontend' } },
    ]);
    assert.deepEqual(valid, { saved: true, count: 2 });
    assert.equal(readMapInsights(root).length, 2);
    assert.deepEqual(writeMapInsights(root, model, [view], [{ title: 'Unknown', detail: 'Invalid target', target: { type: 'node', id: 'made-up' } }]).saved, false);
    assert.equal(readMapInsights(root).length, 2); // rejected writes preserve previous data
    assert.deepEqual(clearMapInsights(root), { cleared: true });
    assert.equal(readMapInsights(root).length, 0);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
