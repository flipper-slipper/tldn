import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { layoutExportCaptions } from '../src/ui/export';
const overlaps = (a: {x:number;y:number;w:number;h:number}, b: {x:number;y:number;w:number;h:number}) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

test('a caption does not overlap its adjacent architecture components', () => {
  const nodes = [
    { x: 130, y: 120, w: 210, h: 100 },
    { x: 390, y: 120, w: 210, h: 100 },
  ];
  const result = layoutExportCaptions([
    { label: 'signs in, checks out cart', midpoint: { x: 365, y: 170 } },
  ], nodes, (s) => s.length * 8);
  assert.ok(result.every((caption) => nodes.every((node) => !overlaps(caption.rect, node))));
});

test('no caption is forced over a component when there is no space', () => {
  const nodes = [{ x: 0, y: 0, w: 1190, h: 842 }];
  const result = layoutExportCaptions([{ label: 'Long connection', midpoint: { x: 550, y: 400 } }], nodes, (s) => s.length * 8);
  assert.equal(result.length, 0);
});

test('captions never overlap each other and very long text is abbreviated', () => {
  const edges = Array.from({length: 20}, (_, i) => ({ label: `Connection ${i} that is a very lengthy sentence spanning the whole page`, midpoint: {x:550,y:350} }));
  const result = layoutExportCaptions(edges, [], (s) => s.length * 8);
  assert.ok(result.every((item) => item.label.length <= 30));
  for (let i=0; i<result.length; i++) for (let j=i+1; j<result.length; j++) assert.ok(!overlaps(result[i].rect,result[j].rect));
});
