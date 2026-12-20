import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {filterCells,aggregateCells,selectResults,filterTaxonomy,resultsCsv,rowKey} from './dist/explorer.mjs';
const results=JSON.parse(readFileSync(new URL('./dist/data/results.json',import.meta.url),'utf8'));
const data=JSON.parse(readFileSync(new URL('./dist/data/benchmark.json',import.meta.url),'utf8'));

test('map filters preserve fixed cohort totals and do not duplicate surveys',()=>{
  for(const [split,count]of Object.entries(data.dataset.split_counts)){
    const selected=filterCells(data.map.cells,{split});assert.equal(selected.reduce((n,row)=>n+row[5],0),count);
    assert.equal(aggregateCells(selected).reduce((n,row)=>n+row.count,0),count);
  }
});
test('year and project filters are combined',()=>{
  const project=data.map.cells[0][3],year=2000;
  const selected=filterCells(data.map.cells,{project,year});assert.ok(selected.every(row=>row[3]===project&&row[4]<=year));
  assert.equal(filterCells(data.map.cells,{project:'does not exist'}).length,0);
});
test('default results keeps one cohort and rank and has 32 unique combinations',()=>{
  const rows=selectResults(results.results);assert.equal(rows.length,32);assert.equal(new Set(rows.map(rowKey)).size,32);
  assert.ok(rows.every(row=>row.test_type==='acc'&&row.target==='alliance'&&row.budget===100&&row.n===9885));
  assert.ok(rows.every((row,i)=>i===0||rows[i-1].accuracy>=row.accuracy));
});
test('stratified cohort retains its own eligibility',()=>{
  const rows=selectResults(results.results,{cohort:'strat'});assert.equal(rows.length,32);assert.ok(rows.every(row=>row.n===4578));
});
test('all seven direct-model ranks are offered at full budget; filters combine',()=>{
  assert.deepEqual(results.ranks,['formation_class','formation_subclass','formation','division','macrogroup','group','alliance']);
  assert.equal(results.results.length,598);
  assert.ok(results.results.every(row=>results.ranks.includes(row.target)&&row.budget===100&&row.seed_count===3));
  const rows=selectResults(results.results,{probe:'random_forest',group:'Time Series GeoFMs',query:'olmo'});
  assert.equal(rows.length,1);assert.equal(rows[0].model,'olmoearth_v1_3');
  assert.equal(selectResults(results.results,{rank:'association'}).length,0);
  assert.equal(selectResults(results.results,{rank:'formation_class'}).length,32);
  assert.equal(selectResults(results.results,{rank:'group',metric:'hierarchical_accuracy'}).length,0);
  assert.equal(selectResults(results.results,{budget:20}).length,0);
});
test('metric sorting and ascending direction are explicit',()=>{
  const rows=selectResults(results.results,{metric:'balanced_accuracy',ascending:true});
  assert.ok(rows.every((row,i)=>i===0||rows[i-1].balanced_accuracy<=row.balanced_accuracy));
});
test('taxonomy search and parent drill use explicit mappings',()=>{
  assert.equal(filterTaxonomy(data.taxonomy).length,363);
  const alliance=data.taxonomy.find(label=>label.rank==='alliance'&&data.taxonomy.some(child=>child.parent_id===label.id));
  const children=filterTaxonomy(data.taxonomy,{rank:'association',parent:alliance.id});assert.ok(children.length>0);assert.ok(children.every(label=>label.parent_id===alliance.id));
  assert.ok(filterTaxonomy(data.taxonomy,{query:'quercus'}).every(label=>label.name.toLowerCase().includes('quercus')));
});
test('CSV export includes snapshot, cohort, rank, method and raw score semantics',()=>{
  const rows=selectResults(results.results).slice(0,2),csv=resultsCsv(rows,results.paper_snapshot.id);assert.equal(csv.split('\r\n').length,4);
  assert.ok(csv.includes(results.paper_snapshot.id));assert.ok(csv.includes('"balanced_accuracy_std"'));assert.ok(csv.includes('"acc"'));
  assert.ok(resultsCsv([{...rows[0],model:'=unsafe'}]).includes("'=unsafe"));
});
