import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {hierarchyIndex,descendantLeaves,gallerySelection,layoutSegments,arcPath,pointStyle,imageScale} from './dist/figure-model.mjs';
const data=JSON.parse(readFileSync(new URL('./dist/data/figure/figure.json',import.meta.url),'utf8'));
const {byId,children}=hierarchyIndex(data.nodes);
const report=JSON.parse(readFileSync(new URL('./dist/data/figure/verification.json',import.meta.url),'utf8'));

test('figure uses the current paper cohort and exactly seven conserved rings',()=>{
  assert.equal(data.survey_count,43227);assert.equal(data.alliance_count,359);assert.equal(data.ranks.length,7);
  for(let depth=0;depth<7;depth++)assert.equal(data.nodes.filter(node=>node.depth===depth).reduce((sum,node)=>sum+node.count,0),data.survey_count);
  for(const node of data.nodes){
    assert.equal(node.path.length,node.depth+1);
    if(node.parent)assert.deepEqual(node.path.slice(0,-1),byId.get(node.parent).path);
    if(node.depth<6)assert.equal(children.get(node.id).reduce((sum,child)=>sum+child.count,0),node.count);
  }
});
test('all donut segments cover their parent angle without overlap or missing weight',()=>{
  const segments=layoutSegments(data.nodes),layout=new Map(segments.map(node=>[node.id,node]));
  for(const node of segments){
    assert.ok(node.end>node.start);
    const parent=layout.get(node.parent)||{start:-Math.PI/2,end:1.5*Math.PI,count:data.survey_count};
    assert.ok(node.start>=parent.start-1e-12&&node.end<=parent.end+1e-12);
    assert.ok(Math.abs((node.end-node.start)/(parent.end-parent.start)-node.count/parent.count)<1e-10);
    assert.ok(!/NaN|undefined|Infinity/.test(arcPath(node.start,node.end,64+node.depth*24,87+node.depth*24)));
  }
  assert.equal(segments.length,data.nodes.length);
  assert.equal((arcPath(0,Math.PI*2,40,60).match(/ A/g)||[]).length,4);
});
test('map points are individually linked to leaf paths and preserve the paper cohort',()=>{
  assert.equal(data.map.points.length,report.mapped_surveys);assert.equal(data.survey_count-data.map.points.length,report.excluded_from_map);
  assert.equal(report.mapped_surveys,43227);assert.equal(report.excluded_from_map,0);
  assert.equal(data.map.paper_points,43075);assert.equal(data.map.additional_points,152);assert.equal(data.map.color_rank,'alliance');
  assert.ok(data.map.maximum_position_error<.002);
  const counts=new Map();
  for(const [x,y,id] of data.map.points){assert.ok(Number.isFinite(x)&&Number.isFinite(y));assert.equal(byId.get(id).depth,6);counts.set(id,(counts.get(id)||0)+1);}
  for(const node of data.nodes.filter(node=>node.depth===6))assert.equal(counts.get(node.id),node.count);
  for(const node of data.nodes.filter(node=>node.depth===0)){
    const leaves=new Set(descendantLeaves(data.nodes,node.id).map(node=>node.id));
    assert.equal([...leaves].reduce((sum,id)=>sum+(counts.get(id)||0),0),node.count);
  }
});
test('top four uses survey counts, deduplicates alliances, and reports exact overflow',()=>{
  const all=gallerySelection(data.nodes);assert.equal(all.items.length,4);assert.equal(all.remaining,355);assert.equal(all.total,359);
  assert.equal(new Set(all.items.map(node=>node.name)).size,4);
  assert.ok(all.items.every((node,i)=>i===0||all.items[i-1].count>=node.count));
  for(const node of data.nodes){
    const result=gallerySelection(data.nodes,node.id);
    assert.equal(result.items.length,Math.min(4,result.total));assert.equal(result.remaining,result.total-result.items.length);
    if(node.depth===6){assert.equal(result.total,1);assert.equal(result.items[0].name,node.name);}
  }
});
test('corrected alliance has one consistent hierarchy and all four surveys',()=>{
  const leaves=data.nodes.filter(node=>node.name==='Deschampsia cespitosa - Festuca rubra Brackish Salt Marsh'&&node.depth===6);
  assert.equal(leaves.length,1);assert.equal(leaves[0].count,4);
  for(const leaf of leaves)assert.deepEqual(descendantLeaves(data.nodes,leaf.id).map(node=>node.id),[leaf.id]);
  const example=gallerySelection(data.nodes,null,1000).items.find(node=>node.name===leaves[0].name);
  assert.equal(example.count,4);
});
test('selection still distinguishes identical names under different paths',()=>{
  const nodes=[{id:'a',name:'Same name',depth:6,path:['Branch A','Same name'],count:2},
    {id:'b',name:'Same name',depth:6,path:['Branch B','Same name'],count:3}];
  assert.deepEqual(descendantLeaves(nodes,'a').map(node=>node.id),['a']);
  assert.deepEqual(descendantLeaves(nodes,'b').map(node=>node.id),['b']);
  assert.equal(gallerySelection(nodes).items.length,1);
  assert.equal(gallerySelection(nodes).items[0].count,5);
});
test('previews and coverage agree; missing imagery remains an explicit blocker',()=>{
  const missing=[...new Set(descendantLeaves(data.nodes).map(node=>node.name))].filter(name=>!data.examples[name]).sort();
  assert.deepEqual(missing,data.coverage.missing);assert.equal(data.coverage.ready,missing.length===0);
  assert.equal(data.coverage.available,Object.keys(data.examples).length);
  for(const [alliance,example] of Object.entries(data.examples)){
    assert.equal(example.hierarchy.length,7);assert.equal(example.hierarchy[6],alliance);
    for(const source of ['naip','sentinel']){
      assert.ok(example[source].valid_fraction>0);assert.ok(example[source].dates.length);
      assert.ok(existsSync(new URL(example[source].url,new URL('./dist/',import.meta.url))));
    }
  }
  const text=readFileSync(new URL('./dist/data/figure/figure.json',import.meta.url),'utf8');
  assert.ok(!text.includes('SurveyID'));assert.ok(!text.includes('/data/vision/'));assert.ok(!text.includes('tiles/naip/'));
});

test('map highlights retain alliance hues and only change opacity and size',()=>{
  for(const node of data.nodes.filter(node=>node.depth===6)){
    const normal=pointStyle(node,true,false,.837),highlight=pointStyle(node,true,true,.837),dimmed=pointStyle(node,false,true,.837);
    assert.equal(normal.color,node.color);assert.equal(highlight.color,node.color);assert.equal(dimmed.color,node.color);
    assert.equal(dimmed.alpha,.04);assert.ok(highlight.alpha>dimmed.alpha);assert.ok(highlight.radius>normal.radius);
  }
});

test('thumbnail scale bars correspond to the real sensor footprints',()=>{
  for(const [footprint,metres,label] of [[134.4,50,'50 m'],[2240,1000,'1 km']]){
    const scale=imageScale(footprint);assert.equal(scale.metres,metres);assert.equal(scale.label,label);
    assert.ok(Math.abs(scale.percent/100*footprint-metres)<1e-9);
  }
});
