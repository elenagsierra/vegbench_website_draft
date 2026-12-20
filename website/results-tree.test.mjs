import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classifiedHierarchy,treeIndex,visibleTree,scoreColor} from './dist/results-tree-model.mjs';
const data=JSON.parse(readFileSync(new URL('./dist/data/results-preview.json',import.meta.url)));
const {children,byId}=treeIndex(data.nodes);
test('measured hierarchy has bounded scores, support and three seeds in both cohorts',()=>{
  assert.equal(data.score_kind,'measured');assert.equal(data.models.length,32);
  assert.equal(data.paper_snapshot.training_regime,'fixed_all_years');
  for(const cohort of ['acc','strat'])for(const node of data.nodes)for(const model of data.models){
    const entry=data.cohorts[cohort].values[node.id][model.id];
    assert.equal(entry.seed_count,3);assert.ok(Number.isInteger(entry.n)&&entry.n>=0);
    for(const metric of ['accuracy','f1']){
      if(entry.n===0){assert.equal(entry[metric],null);assert.equal(entry[`${metric}_std`],null);}
      else{assert.ok(entry[metric]>=0&&entry[metric]<=1);assert.ok(entry[`${metric}_std`]>=0);}
    }
  }
});
test('each rank uses direct model scores and reproduces its aggregate table',()=>{
  const table=JSON.parse(readFileSync(new URL('./dist/data/results.json',import.meta.url)));
  assert.equal(table.paper_snapshot.id,data.paper_snapshot.id);
  assert.equal(data.prediction_kind,'direct');
  for(const cohort of ['acc','strat'])for(const model of data.models)for(const target of table.ranks){
    const row=table.results.find(row=>row.test_type===cohort&&row.model===model.model&&row.source===model.source&&row.probe===model.probe&&row.target===target);
    assert.ok(row);
    const cells=data.nodes.filter(node=>node.target===target).map(node=>data.cohorts[cohort].values[node.id][model.id]).filter(cell=>cell.n>0);
    assert.equal(cells.reduce((sum,cell)=>sum+cell.n,0),row.n);
    for(const [actual,expected] of [
      [cells.reduce((sum,cell)=>sum+cell.accuracy*cell.n,0)/row.n,row.accuracy],
      [cells.reduce((sum,cell)=>sum+cell.accuracy,0)/cells.length,row.balanced_accuracy],
      [cells.reduce((sum,cell)=>sum+cell.f1,0)/cells.length,row.f1_macro]])assert.ok(Math.abs(actual-expected)<1e-12);
  }
});
test('classified results omit the unclassified branch, including during search',()=>{
  const nodes=classifiedHierarchy(data.nodes),ids=new Set(nodes.map(node=>node.id));
  assert.ok(nodes.length<data.nodes.length);
  assert.ok(nodes.every(node=>!node.name.startsWith('Unclassified')));
  assert.ok(nodes.every(node=>node.parent===null||ids.has(node.parent)));
  assert.equal(visibleTree(nodes,new Set(),'Unclassified formation class').length,0);
  assert.equal(visibleTree(nodes,new Set(nodes.map(node=>node.id))).length,nodes.length);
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
