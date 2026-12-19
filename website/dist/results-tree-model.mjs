export function classifiedHierarchy(nodes){
  const {children}=treeIndex(nodes),hidden=new Set();
  function hide(node){hidden.add(node.id);for(const child of children.get(node.id)||[])hide(child);}
  for(const node of children.get(null)||[])if(node.name==='Unclassified formation class')hide(node);
  return nodes.filter(node=>!hidden.has(node.id));
}
export function treeIndex(nodes){
  const byId=new Map(nodes.map(node=>[node.id,node])),children=new Map([[null,[]]]);
  for(const node of nodes){if(!children.has(node.parent))children.set(node.parent,[]);children.get(node.parent).push(node);}
  for(const siblings of children.values())siblings.sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'en'));
  return {byId,children};
}
export function visibleTree(nodes,expanded,query=''){
  const {byId,children}=treeIndex(nodes),q=query.trim().toLocaleLowerCase('en'),matches=new Set();
  if(q)for(const node of nodes)if(node.name.toLocaleLowerCase('en').includes(q)){
    let current=node;while(current&&!matches.has(current.id)){matches.add(current.id);current=byId.get(current.parent);}
  }
  const rows=[];
  function visit(parent){for(const node of children.get(parent)||[]){
    if(q&&!matches.has(node.id))continue;
    const hasChildren=(children.get(node.id)||[]).length>0;
    const open=hasChildren&&(q?true:expanded.has(node.id));
    rows.push({...node,hasChildren,open});if(open)visit(node.id);
  }}
  visit(null);return rows;
}
export function scoreColor(score){
  if(score===null||!Number.isFinite(score))return null;
  const stops=[[241,203,189],[228,237,207],[34,101,70]],value=Math.min(1,Math.max(0,score));
  const index=value<.5?0:1,t=(value-index*.5)*2;
  return `rgb(${stops[index].map((channel,i)=>Math.round(channel+(stops[index+1][i]-channel)*t)).join(',')})`;
}
