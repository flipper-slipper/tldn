import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { positionEdgeLabels } from '../src/ui/label-layout';
import type { ComputedView } from '../src/engine/types';

const view: ComputedView = {
  id: 'test', level: 'context', scope: null, title: 'Test', bounds: {x:0,y:0,w:800,h:300},
  nodes: [
    {id:'a',kind:'system',name:'A',description:'',x:20,y:80,w:150,h:100,frame:false,stub:false,code:0},
    {id:'b',kind:'system',name:'B',description:'',x:550,y:80,w:150,h:100,frame:false,stub:false,code:0},
  ],
  edges: [
    {id:'ab', from:'a',to:'b',label:'sends checkout details', points:[], relations:[]},
    {id:'ab2',from:'a',to:'b',label:'fetches an order', points:[], relations:[]},
  ],
};
const routes = new Map([
  ['ab', {mid:{x:350,y:130},vertical:false}],
  ['ab2', {mid:{x:350,y:145},vertical:false}],
]);

test('overview captions are hidden so they do not cover diagram blocks', () => {
  assert.equal(positionEdgeLabels(view, routes, {x:0,y:0,s:0.5}, {w:800,h:300}).size,0);
});
test('detail captions do not intersect nodes or each other', () => {
  const p=positionEdgeLabels(view,routes,{x:0,y:0,s:1},{w:800,h:300});
  assert.equal(p.size,2);
  const a=p.get('ab')!, b=p.get('ab2')!;
  assert.ok(Math.abs(a.y-b.y)>=28 || Math.abs(a.x-b.x)>=150);
  assert.ok(a.x>170 && a.x<550);
});
test('avoid clipping captions out of viewport', () => {
  const p=positionEdgeLabels(view,new Map([['ab',{mid:{x:10,y:10},vertical:false}]]),{x:0,y:0,s:1},{w:800,h:300});
  assert.equal(p.size,0);
});
