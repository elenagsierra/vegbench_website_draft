import {classifiedHierarchy,treeIndex,visibleTree,scoreColor} from './results-tree-model.mjs';
const text=(tag,className,value)=>{const node=document.createElement(tag);if(className)node.className=className;if(value!==undefined)node.textContent=value;return node;};
const shortName=node=>node.depth===0?(node.name.match(/\(([^)]+)\)/)?.[1]||node.name):node.name;
export async function initializeResultsTree(container){
  try{
    const response=await fetch(new URL('./data/results-preview.json',import.meta.url));
    if(!response.ok)throw new Error(`Results explorer data: ${response.status}`);
    renderResultsTree(container,await response.json());
  }catch(error){container.replaceChildren(text('p','load-error','The hierarchy explorer could not be loaded. Please reload the page.'));console.error(error);}
}
export function renderResultsTree(container,data){
  if(data.schema_version!==1)throw new Error('Unsupported hierarchy results version');
  const nodes=classifiedHierarchy(data.nodes),{children}=treeIndex(nodes),expanded=new Set();
  const first=(children.get(null)||[])[0];if(first)expanded.add(first.id);
  const selected=new Set(data.default_models);let metric='accuracy',query='',cohort=document.documentElement.dataset.resultsCohort||'acc';
  const heading=text('div','tree-heading'),titles=text('div'),title=text('h3',null,'Explore results by vegetation');
  const preview=text('span','tree-preview-badge',data.score_kind==='illustrative'?'Design preview · illustrative scores':'Measured results');
  titles.append(preview,title,text('p','tree-subtitle','Fixed imagery · 100% training budget · Each level uses a model trained directly at that rank.'));
  const actions=text('div','tree-actions'),expand=text('button','tree-action','Expand all'),collapse=text('button','tree-action','Collapse all');
  expand.type=collapse.type='button';actions.append(expand,collapse);heading.append(titles,actions);
  const toolbar=text('div','tree-toolbar'),metrics=text('div','tree-metrics');metrics.setAttribute('role','group');metrics.setAttribute('aria-label','Hierarchy score metric');
  const metricButtons=new Map();for(const [id,label] of [['accuracy','Accuracy'],['f1','F1 score']]){
    const button=text('button',null,label);button.type='button';button.dataset.treeMetric=id;
    button.addEventListener('click',()=>{metric=id;render();});metrics.append(button);metricButtons.set(id,button);
  }
  const searchLabel=text('label','tree-search'),search=text('input');search.type='search';search.placeholder='Find vegetation…';search.setAttribute('aria-label','Search vegetation hierarchy');searchLabel.append(search);
  const modelMenu=text('details','tree-model-menu'),modelSummary=text('summary'),choices=text('div','tree-model-choices');
  modelMenu.append(modelSummary,choices);
  const modelInputs=[];
  for(const model of data.models){
    const label=text('label'),input=text('input');input.type='checkbox';input.value=model.id;input.checked=selected.has(model.id);
    label.append(input,text('span',null,model.name));choices.append(label);modelInputs.push(input);
    input.addEventListener('change',()=>{if(input.checked)selected.add(model.id);else selected.delete(model.id);render();});
  }
  const cohorts=text('div','tree-metrics');cohorts.setAttribute('role','group');cohorts.setAttribute('aria-label','Hierarchy test cohort');
  const cohortButtons=new Map();
  for(const [id,label] of [['acc','Accuracy assessment'],['strat','Stratified']]){
    const button=text('button',null,label);button.type='button';button.dataset.treeCohort=id;
    button.addEventListener('click',()=>{document.documentElement.dataset.resultsCohort=id;document.dispatchEvent(new CustomEvent('vegbench:cohort',{detail:id}));});
    cohorts.append(button);cohortButtons.set(id,button);
  }
  document.addEventListener('vegbench:cohort',event=>{cohort=event.detail;render();});
  toolbar.append(cohorts,metrics,searchLabel,modelMenu);
  const wrap=text('div','tree-table-scroll');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','Expandable vegetation results. Scroll for more rows and model columns.');
  const table=text('table','tree-table'),caption=text('caption','sr-only','Models as columns and vegetation hierarchy as expandable rows. Scores are percentages.'),head=text('thead'),body=text('tbody');
  table.append(caption,head,body);wrap.append(table);
  const empty=text('p','tree-empty','No matching vegetation. Try another name.');empty.hidden=true;
  const foot=text('div','tree-foot'),status=text('span','tree-status');status.setAttribute('aria-live','polite');
  const legend=text('div','tree-legend');legend.setAttribute('aria-label','Score colors range from 0 to 100 percent');legend.append(text('span',null,'0%'),text('span','tree-color-ramp'),text('span',null,'100%'));foot.append(status,legend);
  const note=text('p','tree-preview-note',data.description+' Hover over a score for test support and seed standard deviation.');
  container.replaceChildren(heading,toolbar,wrap,empty,foot,note);
  expand.addEventListener('click',()=>{for(const [id,list] of children)if(id&&list.length)expanded.add(id);render();});
  collapse.addEventListener('click',()=>{expanded.clear();query='';search.value='';render();});
  search.addEventListener('input',()=>{query=search.value;render();});
  function render(focusId){
    const models=data.models.filter(model=>selected.has(model.id)),rows=visibleTree(nodes,expanded,query);
    for(const [id,button] of cohortButtons)button.setAttribute('aria-pressed',String(id===cohort));
    for(const [id,button] of metricButtons)button.setAttribute('aria-pressed',String(id===metric));
    modelSummary.textContent=`Models (${models.length})`;
    for(const input of modelInputs)input.disabled=input.checked&&selected.size===1;
    const header=text('tr'),corner=text('th','tree-corner','Vegetation hierarchy');corner.scope='col';header.append(corner);
    for(const model of models){const cell=text('th');cell.scope='col';cell.append(text('span','tree-model-name',model.name),text('span','tree-model-family',model.family));header.append(cell);}
    head.replaceChildren(header);body.replaceChildren();
    for(const node of rows){
      const row=text('tr');row.dataset.resultNode=node.id;row.dataset.depth=node.depth;
      const label=text('th','tree-node');label.scope='row';label.style.setProperty('--tree-depth',node.depth);
      const line=text('div','tree-node-line');
      const name=text(node.hasChildren?'button':'span','tree-node-name');
      name.title=node.name;
      const chevron=text('span','tree-chevron',node.hasChildren?(node.open?'▾':'▸'):'·');chevron.setAttribute('aria-hidden','true');
      const copy=text('span','tree-node-copy'),rank=text('span','tree-node-rank');
      rank.append(text('span','tree-rank-number',String(node.depth+1)),text('span',null,data.ranks[node.depth]));
      copy.append(rank,text('span','tree-node-title',shortName(node)));
      name.append(chevron,copy);
      if(node.hasChildren){
        name.type='button';name.dataset.toggleNode=node.id;name.setAttribute('aria-expanded',String(node.open));name.setAttribute('aria-label',`${node.open?'Collapse':'Expand'} ${node.name}`);
        name.addEventListener('click',()=>{if(node.open)expanded.delete(node.id);else expanded.add(node.id);query='';search.value='';render(node.id);});
      }
      line.append(name);label.append(line);row.append(label);
      for(const model of models){
        const entry=data.cohorts[cohort].values[node.id]?.[model.id],score=entry?.[metric]??null,cell=text('td'),chip=text('span','tree-score',score===null?'—':(score*100).toFixed(1));
        if(score!==null){chip.style.backgroundColor=scoreColor(score);chip.classList.toggle('tree-score-dark',score>.9);}
        const detail=score===null?'No test surveys':`${(score*100).toFixed(1)}% ± ${(entry[`${metric}_std`]*100).toFixed(1)} · ${entry.n.toLocaleString()} test surveys · 3 seeds`;
        chip.title=`${model.name} · ${node.name} · ${cohort==='acc'?'AA':'Stratified'} · trained for ${data.ranks[node.depth]} · ${metric==='f1'?'F1 score':'Accuracy (recall)'} · ${detail}`;
        chip.tabIndex=0;chip.setAttribute('aria-label',chip.title);
        cell.append(chip);row.append(cell);
      }
      body.append(row);
    }
    empty.hidden=rows.length>0;status.textContent=`${cohort==='acc'?'AA':'Stratified'} · ${rows.length} visible rows · ${models.length} models`;
    if(focusId)body.querySelector(`[data-toggle-node="${focusId}"]`)?.focus({preventScroll:true});
  }
  render();
}
