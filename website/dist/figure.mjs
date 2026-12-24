import {hierarchyIndex,descendantLeaves,gallerySelection,layoutSegments,arcPath,pointStyle,imageScale} from './figure-model.mjs';
const NS='http://www.w3.org/2000/svg';
const number=value=>new Intl.NumberFormat('en-US').format(value);
function html(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
function svg(tag,attributes){const node=document.createElementNS(NS,tag);for(const [key,value] of Object.entries(attributes))node.setAttribute(key,value);return node;}
const dateRange=dates=>{const days=[...new Set(dates.map(date=>date.slice(0,10)))].sort();return days.length>1?`${days[0]} – ${days.at(-1)} composite`:days[0]||'Date unavailable';};

export function createScaleBar(footprintMetres){
  const scale=imageScale(footprintMetres);
  const bar=html('span','image-scale');
  bar.style.width=scale.percent+'%';
  bar.setAttribute('role','img');
  bar.setAttribute('aria-label','Scale bar: '+scale.label);
  bar.append(html('span','image-scale-label',scale.label),html('span','image-scale-line'));
  return bar;
}

export async function initializeFigure(container){
  try{
    const response=await fetch(new URL('./data/figure/figure.json',import.meta.url));
    if(!response.ok)throw new Error(`Figure data: ${response.status}`);
    const data=await response.json();
    if(data.schema_version!==1)throw new Error('Unsupported figure data version');
    renderFigure(container,data);
  }catch(error){
    container.replaceChildren(html('p','load-error','The interactive figure could not be loaded. Please reload the page.'));
    console.error(error);
  }
}

export function renderFigure(container,data){
  const {byId,children}=hierarchyIndex(data.nodes);
  let selected=null,galleryTimer,drawFrame;
  const selectedPaths=new Map();
  const intro=html('p','figure-instructions','Hover over a donut segment to explore its surveys and imagery. Select a segment by tapping, using the menu, or using the arrow keys on the donut.');
  const controls=html('div','figure-controls');
  const label=html('label',null,'Explore vegetation');
  const menu=html('select');menu.id='figure-node';
  const all=html('option',null,'All vegetation');all.value='';menu.append(all);
  data.ranks.forEach((rank,depth)=>{
    const group=html('optgroup');group.label=rank;
    data.nodes.filter(node=>node.depth===depth).sort((a,b)=>a.name.localeCompare(b.name,'en')).forEach(node=>{
      const option=html('option',null,`${node.name} · ${number(node.count)} surveys`);
      option.value=node.id;option.title=node.path.join(' → ');group.append(option);
    });menu.append(group);
  });
  label.append(menu);
  const reset=html('button','figure-reset','Reset figure');reset.type='button';
  controls.append(label,reset);
  const notice=data.coverage.ready?null:html('p','figure-coverage figure-blocked',`Publication blocked: paired imagery available for ${data.coverage.available} of ${data.coverage.required} alliances. Missing: ${data.coverage.missing.join(', ')}.`);
  if(notice)notice.setAttribute('role','status');
  const panels=html('div','figure-panels'),donutPanel=html('div','donut-panel'),mapPanel=html('div','map-panel');
  const donut=svg('svg',{viewBox:'-235 -235 470 470',class:'hierarchy-donut',role:'group','aria-label':'Vegetation hierarchy donut. Arrow left and right move among siblings; up moves to the parent; down moves into a branch. Escape resets.'});
  const centerCount=svg('text',{x:0,y:-2,'text-anchor':'middle',class:'donut-count'});centerCount.textContent=number(data.survey_count);
  const centerLabel=svg('text',{x:0,y:17,'text-anchor':'middle',class:'donut-center-label'});centerLabel.textContent='surveys';
  let rovingId=(children.get(null)||[])[0]?.id;
  for(const segment of layoutSegments(data.nodes)){
    const inner=64+segment.depth*24,outer=inner+23;
    const path=svg('path',{d:arcPath(segment.start,segment.end,inner,outer),fill:segment.color,'data-node':segment.id,role:'button',tabindex:segment.id===rovingId?0:-1,'aria-label':`${data.ranks[segment.depth]}: ${segment.path.join(' → ')}; ${number(segment.count)} surveys`,'aria-pressed':'false'});
    const title=svg('title',{});title.textContent=`${data.ranks[segment.depth]}: ${segment.name} (${number(segment.count)} surveys)`;path.append(title);
    path.addEventListener('pointerenter',()=>select(segment.id));
    path.addEventListener('click',()=>select(segment.id));
    path.addEventListener('focus',()=>select(segment.id));
    path.addEventListener('keydown',event=>{
      let next;
      const siblings=children.get(segment.parent),index=siblings.findIndex(node=>node.id===segment.id);
      if(event.key==='ArrowRight')next=siblings[(index+1)%siblings.length];
      if(event.key==='ArrowLeft')next=siblings[(index-1+siblings.length)%siblings.length];
      if(event.key==='ArrowUp')next=byId.get(segment.parent);
      if(event.key==='ArrowDown')next=children.get(segment.id)?.[0];
      if(event.key==='Home')next=children.get(null)?.[0];
      if(event.key==='Escape'){event.preventDefault();select(null);}
      if(event.key==='Enter'||event.key===' '){event.preventDefault();select(segment.id);}
      if(next){event.preventDefault();selectedPaths.get(next.id).focus();}
    });
    selectedPaths.set(segment.id,path);donut.append(path);
  }
  donut.append(centerCount,centerLabel);
  donutPanel.append(html('h4',null,'VegBench Vegetation hierarchy'),donut);
  const mapTitle=html('h4',null,'VegBench survey locations');
  const mapWrap=html('div','figure-map');mapWrap.style.aspectRatio=`${data.map.width} / ${data.map.height}`;
  const boundary=html('img');boundary.src=new URL('./data/figure/california.svg',import.meta.url).href;boundary.alt='California boundary';boundary.width=Math.ceil(data.map.width);boundary.height=Math.ceil(data.map.height);
  const canvas=html('canvas');canvas.setAttribute('role','img');
  const guide=svg('svg',{viewBox:'-123 -123 246 246',class:'level-guide',role:'img','aria-label':`Hierarchy levels, inner to outer: ${data.ranks.join(', ')}`});
  guide.append(svg('circle',{r:121,fill:'white'}));
  const guideRings=[];
  data.ranks.forEach((rank,depth)=>{
    const radius=23+depth*15,labelRadius=radius-3,diagonal=labelRadius/Math.sqrt(2);
    const group=svg('g',{class:'level-guide-ring','data-level':depth});
    group.append(svg('circle',{r:radius,fill:'none'}));
    const track=svg('path',{id:`level-guide-label-${depth}`,d:`M${-diagonal},${diagonal} A${labelRadius},${labelRadius} 0 1 1 ${diagonal},${diagonal}`,fill:'none',stroke:'none'});
    const text=svg('text',{'text-anchor':'middle'}),textPath=svg('textPath',{href:`#level-guide-label-${depth}`,startOffset:'50%'});
    textPath.textContent=rank;text.append(textPath);group.append(track,text);guide.append(group);guideRings.push(group);
  });
  mapWrap.append(boundary,canvas,guide);mapPanel.append(mapTitle,mapWrap);
  const narrowLayout=window.matchMedia('(max-width:700px)');
  function positionGuide(){(narrowLayout.matches?donutPanel:mapWrap).append(guide);}
  narrowLayout.addEventListener('change',positionGuide);
  positionGuide();
  const galleryPanel=html('div','gallery-panel');
  panels.append(donutPanel,mapPanel,galleryPanel);
  const selection=html('p','figure-selection');selection.setAttribute('aria-live','polite');
  const galleryTitle=html('h4','gallery-title'),gallery=html('div','imagery-gallery'),overflow=html('p','gallery-overflow');
  galleryPanel.append(galleryTitle,gallery,overflow);
  container.replaceChildren(...[notice,selection,panels, intro, controls].filter(Boolean));
  function drawMap(){
    const width=mapWrap.clientWidth||data.map.width,ratio=window.devicePixelRatio||1;
    canvas.width=Math.round(width*ratio);canvas.height=Math.round(width*data.map.height/data.map.width*ratio);
    const ctx=canvas.getContext('2d');ctx.scale(canvas.width/data.map.width,canvas.height/data.map.height);
    const leaves=new Set(descendantLeaves(data.nodes,selected).map(node=>node.id));
    const draw=(active)=>{
      for(const [x,y,id] of data.map.points){
        if(leaves.has(id)!==active)continue;
        const style=pointStyle(byId.get(id),active,Boolean(selected),data.map.radius);
        ctx.fillStyle=style.color;ctx.globalAlpha=style.alpha;
        const radius=style.radius;
        ctx.beginPath();
        for(let i=0;i<6;i++){const a=i*Math.PI/3;ctx.lineTo(x+Math.cos(a)*radius,y+Math.sin(a)*radius);}
        ctx.closePath();ctx.fill();
      }
    };
    draw(false);draw(true);
    const count=data.map.points.filter(point=>leaves.has(point[2])).length;
    canvas.setAttribute('aria-label',`${number(count)} matching survey locations highlighted on California. ${number(data.map.points.length)} total mapped surveys.`);
  }
  function renderGallery(){
    const result=gallerySelection(data.nodes,selected);
    galleryTitle.textContent=`Alliance imagery examples · ${result.total} alliance${result.total===1?'':'s'}`;
    gallery.replaceChildren();
    for(const alliance of result.items){
      const example=data.examples[alliance.name],card=html('article','alliance-card');
      const heading=html('h5',null,alliance.name);heading.title=alliance.name;heading.style.borderLeftColor=alliance.representative.color;
      card.append(heading);
      const hierarchy=html('ol','image-hierarchy');
      const path=example?.hierarchy||alliance.representative.path;
      path.forEach((name,index)=>{const item=html('li');item.append(html('span','hierarchy-rank',data.ranks[index]),document.createTextNode(name));hierarchy.append(item);});
      const details=html('details','image-hierarchy-details'),summary=html('summary',null,'Full hierarchy');
      summary.title=path.join(' → ');details.append(summary,hierarchy);card.append(details);
      const pair=html('div','image-pair');
      for(const source of ['naip','sentinel']){
        const imageFigure=html('figure'),metadata=example?.[source];
        imageFigure.append(html('h6',null,source==='naip'?'NAIP':'Sentinel-2'));
        if(metadata){
          const image=html('img');image.src=new URL(metadata.url,import.meta.url).href;image.alt=`${source==='naip'?'NAIP':'Sentinel-2'} RGB example of ${alliance.name}`;
          image.width=224;image.height=224;image.loading='lazy';image.decoding='async';
          image.addEventListener('error',()=>image.replaceWith(html('p','image-unavailable','Image could not be loaded.')),{once:true});
          const thumbnail=html('div','image-thumbnail');
          thumbnail.append(image,createScaleBar(metadata.footprint_m));
          const dates=dateRange(metadata.dates);image.title=dates;
          imageFigure.append(thumbnail,html('figcaption','sr-only',dates));
        }else imageFigure.append(html('p','image-unavailable','Required imagery pair unavailable. Publication blocked.'));
        pair.append(imageFigure);
      }
      card.append(pair);
      if(example?.hierarchy.some((name,index)=>name!==alliance.representative.path[index]))card.append(html('p','example-context','This alliance occurs under multiple hierarchy paths. The hierarchy above describes the pictured survey.'));
      gallery.append(card);
    }
    overflow.hidden=!result.remaining;
    overflow.textContent=result.remaining?`… ${result.remaining} more alliances. Showing the 4 most common in this selection.`:'';
  }
  function select(id){
    if(id===selected&&gallery.childElementCount)return;
    selected=id;menu.value=id||'';
    const node=byId.get(id);
    if(id){selectedPaths.get(rovingId)?.setAttribute('tabindex','-1');rovingId=id;selectedPaths.get(id).setAttribute('tabindex','0');}
    for(const [nodeId,path] of selectedPaths){
      const candidate=byId.get(nodeId);
      const related=!node||candidate.path.every((name,i)=>node.path[i]===name)||node.path.every((name,i)=>candidate.path[i]===name);
      path.classList.toggle('is-muted',!related);path.classList.toggle('is-selected',nodeId===id);path.setAttribute('aria-pressed',String(nodeId===id));
    }
    guideRings.forEach((ring,depth)=>ring.classList.toggle('is-active',node?.depth===depth));
    guide.setAttribute('aria-label',`Hierarchy levels, inner to outer: ${data.ranks.join(', ')}${node?`. Selected level: ${data.ranks[node.depth]}`:''}`);
    centerCount.textContent=number(node?.count||data.survey_count);
    selection.textContent=node?`${data.ranks[node.depth]}: ${node.path.join(' → ')} · ${number(node.count)} surveys`:`All vegetation · ${number(data.survey_count)} surveys · ${data.alliance_count} alliances`;
    clearTimeout(galleryTimer);galleryTimer=setTimeout(renderGallery,100);
    cancelAnimationFrame(drawFrame);drawFrame=requestAnimationFrame(drawMap);
  }
  menu.addEventListener('change',()=>select(menu.value||null));reset.addEventListener('click',()=>select(null));
  const observer=new ResizeObserver(()=>{cancelAnimationFrame(drawFrame);drawFrame=requestAnimationFrame(drawMap);});observer.observe(mapWrap);
  select(null);renderGallery();drawMap();
}
