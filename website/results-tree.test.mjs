import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {treeIndex,visibleTree,scoreColor} from './dist/results-tree-model.mjs';
const data=JSON.parse(readFileSync(new URL('./dist/data/results-preview.json',import.meta.url)));
const {children,byId}=treeIndex(data.nodes);
test('design data are explicitly illustrative and every cell is a bounded score',()=>{
  assert.equal(data.score_kind,'illustrative');assert.equal(data.models.length,6);
  for(const node of data.nodes)for(const model of data.models)for(const metric of ['accuracy','f1']){
    assert.ok(data.values[node.id][model.id][metric]>=0&&data.values[node.id][model.id][metric]<=1);
  }
});
test('collapsed tree shows roots; expansion reveals direct children and preserves ordering',()=>{
  const collapsed=visibleTree(data.nodes,new Set());assert.equal(collapsed.length,children.get(null).length);
  const root=collapsed[0],opened=visibleTree(data.nodes,new Set([root.id]));
  assert.equal(opened.length,collapsed.length+children.get(root.id).length);
  assert.equal(opened[1].parent,root.id);assert.equal(visibleTree(data.nodes,new Set(data.nodes.map(n=>n.id))).length,data.nodes.length);
});
test('search retains ancestors and leaves nonmatching branches out',()=>{
  const leaf=data.nodes.find(n=>n.depth===6&&n.name==='Abies concolor');
  const rows=visibleTree(data.nodes,new Set(),leaf.name);
  assert.ok(rows.some(n=>n.id===leaf.id));let node=leaf;
  while(node){assert.ok(rows.some(n=>n.id===node.id));node=byId.get(node.parent);}
  assert.equal(visibleTree(data.nodes,new Set(),'nothing matches xyz').length,0);
});
test('color scale is fixed from zero to one and missing data have no fill',()=>{
  assert.equal(scoreColor(0),'rgb(241,203,189)');assert.equal(scoreColor(.5),'rgb(228,237,207)');assert.equal(scoreColor(1),'rgb(34,101,70)');assert.equal(scoreColor(null),null);
});
