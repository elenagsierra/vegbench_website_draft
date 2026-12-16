// Pure hierarchy and geometry logic shared by the figure and its tests.
export function hierarchyIndex(nodes){
  const byId=new Map(nodes.map(node=>[node.id,node])),children=new Map([[null,[]]]);
  for(const node of nodes){if(!children.has(node.parent))children.set(node.parent,[]);children.get(node.parent).push(node);}
  for(const siblings of children.values())siblings.sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'en'));
  return {byId,children};
}
export function descendantLeaves(nodes,selected=null){
  const {byId}=hierarchyIndex(nodes),root=selected?byId.get(selected):null;
  return nodes.filter(node=>node.depth===6&&(!selected||(root&&root.path.every((name,i)=>node.path[i]===name))));
}
export function gallerySelection(nodes,selected=null,limit=4){
  const alliances=new Map();
  for(const node of descendantLeaves(nodes,selected)){
    const previous=alliances.get(node.name);
    if(previous){previous.count+=node.count;if(node.count>previous.representative.count)previous.representative=node;}
    else alliances.set(node.name,{name:node.name,count:node.count,representative:node});
  }
  const sorted=[...alliances.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'en'));
  return {items:sorted.slice(0,limit),total:sorted.length,remaining:Math.max(0,sorted.length-limit)};
}
export function layoutSegments(nodes){
  const {children}=hierarchyIndex(nodes),segments=[];
  function visit(parent,start,end){
    const siblings=children.get(parent)||[],total=siblings.reduce((sum,node)=>sum+node.count,0);
    let angle=start;
    siblings.forEach((node,index)=>{
      const next=index===siblings.length-1?end:angle+(end-start)*node.count/total;
      segments.push({...node,start:angle,end:next});visit(node.id,angle,next);angle=next;
    });
  }
  visit(null,-Math.PI/2,Math.PI*1.5);return segments;
}
export function arcPath(start,end,inner,outer){
  // Two half-arcs also handle a complete circle without a zero-length SVG arc.
  const mid=(start+end)/2,point=(angle,r)=>`${Math.cos(angle)*r},${Math.sin(angle)*r}`;
  return `M${point(start,outer)} A${outer},${outer} 0 0 1 ${point(mid,outer)} A${outer},${outer} 0 0 1 ${point(end,outer)} L${point(end,inner)} A${inner},${inner} 0 0 0 ${point(mid,inner)} A${inner},${inner} 0 0 0 ${point(start,inner)} Z`;
}

// Highlight by opacity and size while preserving the alliance's palette hue.
export function pointStyle(node,active,hasSelection,radius){
  return {color:node.color,alpha:active?(hasSelection ? .95 : .72):.04,radius:active&&hasSelection?1.45:radius};
}

// A short round-number scale bar, proportional to the native tile footprint.
export function imageScale(footprint){
  const target=footprint/2,power=10**Math.floor(Math.log10(target));
  const metres=[5,2,1].find(value=>value*power<=target)*power;
  return {metres,percent:metres/footprint*100,label:metres>=1000?`${metres/1000} km`:`${metres} m`};
}
