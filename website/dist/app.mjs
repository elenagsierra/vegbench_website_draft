import {initializeResultsTree} from './results-tree.mjs';
import {initializeFigure} from './figure.mjs';
import {RANK_NAMES,METHOD_NAMES,modelName,selectResults,resultsCsv} from './explorer.mjs';

const $=id=>document.getElementById(id);
const number=value=>new Intl.NumberFormat('en-US').format(value);
const percent=value=>(value*100).toFixed(1);
let data,visibleRows=[];
let state={cohort:'acc',rank:'alliance',metric:'accuracy',budget:100,probe:'paper_default',group:'all',query:'',ascending:false};

function element(tag,attributes={},children=[]){
  const node=document.createElement(tag);
  for(const [key,value] of Object.entries(attributes)){
    if(key==='class')node.className=value;
    else if(key==='text')node.textContent=value;
    else node.setAttribute(key,value);
  }
  node.append(...children);
  return node;
}

function initializeQuickstart(){
  const tabs=[...document.querySelectorAll('[role="tab"]')];
  function activateTab(index){
    tabs.forEach((tab,i)=>{
      tab.setAttribute('aria-selected',String(i===index));
      tab.tabIndex=i===index?0:-1;
      $(tab.getAttribute('aria-controls')).hidden=i!==index;
    });
  }
  tabs.forEach((tab,index)=>{
    tab.addEventListener('click',()=>activateTab(index));
    tab.addEventListener('keydown',event=>{
      let next;
      if(event.key==='ArrowRight')next=(index+1)%tabs.length;
      if(event.key==='ArrowLeft')next=(index-1+tabs.length)%tabs.length;
      if(event.key==='Home')next=0;
      if(event.key==='End')next=tabs.length-1;
      if(next!==undefined){event.preventDefault();activateTab(next);tabs[next].focus();}
    });
  });
  for(const button of document.querySelectorAll('[data-copy-target]')){
    button.addEventListener('click',async()=>{
      try{
        await navigator.clipboard.writeText($(button.dataset.copyTarget).textContent);
        button.textContent='Copied';
        setTimeout(()=>{button.textContent='Copy';},1800);
      }catch{button.textContent='Select code to copy';}
    });
  }
}

function initializeResults(){
  state.cohort=document.documentElement.dataset.resultsCohort||state.cohort;
  for(const rank of data.ranks)$('result-rank').append(element('option',{value:rank,text:RANK_NAMES[rank]}));
  $('result-rank').value='alliance';
  for(const group of [...new Set(data.results.map(row=>row.group))].sort()){
    $('result-group').append(element('option',{value:group,text:group}));
  }
  for(const [id,key] of [['result-rank','rank'],['result-metric','metric'],['result-budget','budget'],['result-probe','probe'],['result-group','group']]){
    $(id).addEventListener('change',event=>{
      state[key]=key==='budget'?Number(event.target.value):event.target.value;
      state.ascending=false;
      renderResults();
    });
  }
  $('model-search').addEventListener('input',event=>{state.query=event.target.value;renderResults();});
  for(const button of document.querySelectorAll('[data-cohort]')){
    button.addEventListener('click',()=>{document.documentElement.dataset.resultsCohort=button.dataset.cohort;document.dispatchEvent(new CustomEvent('vegbench:cohort',{detail:button.dataset.cohort}));});
  }
  document.addEventListener('vegbench:cohort',event=>{state.cohort=event.detail;renderResults();});
  for(const button of document.querySelectorAll('[data-sort]')){
    button.addEventListener('click',()=>{
      const metric=button.dataset.sort;
      if(metric==='hierarchical_accuracy'&&state.rank!=='alliance')return;
      state.ascending=state.metric===metric?!state.ascending:false;
      state.metric=metric;
      $('result-metric').value=metric;
      renderResults();
    });
  }
  $('reset-results').addEventListener('click',()=>{
    state={cohort:state.cohort,rank:'alliance',metric:'accuracy',budget:100,probe:'paper_default',group:'all',query:'',ascending:false};
    for(const [id,value] of [['result-rank','alliance'],['result-metric','accuracy'],['result-budget','100'],['result-probe','paper_default'],['result-group','all'],['model-search','']])$(id).value=value;
    renderResults();
  });
  $('export-results').addEventListener('click',()=>{
    const blob=new Blob([resultsCsv(visibleRows,data.paper_snapshot.id)],{type:'text/csv;charset=utf-8;'});
    const url=URL.createObjectURL(blob);
    const link=element('a',{href:url,download:`vegbench-${state.cohort}-${state.rank}-budget${state.budget}.csv`});
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  renderResults();
}

function scoreCell(row,metric){
  const cell=element('td');
  if(row[metric]===null){
    cell.append(element('span',{text:'—','aria-label':'Not defined for this rank'}));
  }else{
    cell.append(element('span',{class:state.metric===metric?'selected-metric':'',text:percent(row[metric])}),
      element('span',{class:'deviation',text:` ± ${percent(row[`${metric}_std`])}`}));
  }
  return cell;
}

function renderResults(){
  if(state.rank!=='alliance'&&state.metric==='hierarchical_accuracy'){
    state.metric='accuracy';
    $('result-metric').value='accuracy';
  }
  $('result-metric').querySelector('[value="hierarchical_accuracy"]').disabled=state.rank!=='alliance';
  visibleRows=selectResults(data.results,state);
  for(const button of document.querySelectorAll('[data-cohort]')){
    const active=button.dataset.cohort===state.cohort;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  }
  for(const button of document.querySelectorAll('[data-sort]')){
    const active=button.dataset.sort===state.metric;
    button.closest('th').setAttribute('aria-sort',active?(state.ascending?'ascending':'descending'):'none');
    button.disabled=button.dataset.sort==='hierarchical_accuracy'&&state.rank!=='alliance';
  }
  const full=data.dataset.split_counts[`test_${state.cohort}`];
  const counts=[...new Set(visibleRows.map(row=>row.n))].sort((a,b)=>a-b);
  const eligible=counts.length===1?number(counts[0]):counts.length?`${number(counts[0])}–${number(counts.at(-1))}`:'0';
  $('result-context').textContent=`${RANK_NAMES[state.rank]} · ${state.cohort==='acc'?'AA':'Stratified'} · ${eligible} eligible / ${number(full)} surveys`;
  $('results-body').replaceChildren();
  visibleRows.forEach(row=>{
    $('results-body').append(element('tr',{},[
      element('td',{},[element('span',{class:'model-name',text:modelName(row.model)})]),
      element('td',{class:'model-family',text:row.group}),
      scoreCell(row,'accuracy'),scoreCell(row,'balanced_accuracy'),scoreCell(row,'hierarchical_accuracy'),
      element('td',{},[element('span',{class:'method-label',text:METHOD_NAMES[row.probe]||row.probe})])
    ]));
  });
  $('no-results').hidden=visibleRows.length>0;
  $('result-count').textContent=`${visibleRows.length} results`;
  $('export-results').disabled=!visibleRows.length;
}

async function boot(){
  const response=await fetch(new URL('./data/results.json',import.meta.url));
  if(!response.ok)throw new Error(`Could not load results (${response.status})`);
  data=await response.json();
  if(data.schema_version!==1)throw new Error('Unsupported results version');
  initializeResults();
}

initializeQuickstart();
// The overview grows after the browser's initial jump to the Results section.
const initialAnchor = location.hash;
initializeFigure($('vegetation-figure')).then(() => {
  if (initialAnchor === location.hash && ['#results', '#recall-figure'].includes(initialAnchor)) {
    document.querySelector(initialAnchor).scrollIntoView({behavior:'instant'});
  }
});
initializeResultsTree($('hierarchy-results'));
if($('results-body'))boot().catch(error=>{
  $('load-error').hidden=false;
  $('load-error').textContent='Results could not be loaded. Please reload the page.';
  $('result-context').textContent='Results unavailable.';
  console.error(error);
});
