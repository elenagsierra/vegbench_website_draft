// Pure, browser-independent filtering and export logic.
export const RANK_NAMES = {formation_class:'Formation class',formation_subclass:'Formation subclass',formation:'Formation',division:'Division',macrogroup:'Macrogroup',group:'Group',alliance:'Alliance',association:'Association'};
export const SPLIT_NAMES = {train:'Training',val:'Validation',test_strat:'Spatially stratified test',test_acc:'Accuracy-assessment test'};
export const COLORS = {train:'#496347',val:'#78959b',test_strat:'#b79445',test_acc:'#ac694f'};
export const METHOD_NAMES = {linear:'Linear probe',image:'Supervised image',mlp:'MLP',random_forest:'Random forest',nearest_neighbors:'Nearest neighbors'};
const MODEL_NAMES={olmoearth_v1_3:'OlmoEarth v1.3',alphaearth:'AlphaEarth',tessera_v1:'TESSERA',dinov3_sat:'DINOv3 · satellite',dinov3:'DINOv3',ResNet50:'ResNet-50','ViT-Large':'ViT-Large',copernicus_glo30:'Copernicus GLO-30',lat_lon:'Latitude / longitude',lat_lon_copernicus:'Location + elevation',werk_lidar:'WERK LiDAR',sentinel_center_pixel:'Sentinel-2 center pixel',landsat_center_pixel:'Landsat center pixel',naip_center_pixel:'NAIP center pixel',deepbiosphere:'Deepbiosphere',prithvi_v2_hls:'Prithvi v2 HLS',prithvi_v2:'Prithvi v2',polaris:'POLARIS',mosaiks:'MOSAIKS',satclip:'SatCLIP',crisp:'CRISP',clay_naip:'Clay · NAIP',clay_sentinel:'Clay · Sentinel-2',prom3e_sat:'ProM3E',taxabind_sat:'TaxaBind'};
export function modelName(model){return MODEL_NAMES[model]||model.replaceAll('_',' ');}
export function sourceName(source){return ({global:'Global product',naip:'NAIP',sentinel:'Sentinel-2',sentinel2:'Sentinel-2',landsat:'Landsat',hls:'HLS',rgb:'RGB',sat:'Satellite',satellite:'Satellite'})[source]||source.replaceAll('_',' ');}
export function rowKey(row){return [row.model,row.source,row.probe,row.target,row.budget,row.test_type].join('|');}
export function filterCells(cells,{split='all',project='all',year=2023}={}){
  return cells.filter(row=>(split==='all'||row[2]===split)&&(project==='all'||row[3]===project)&&row[4]<=Number(year));
}
export function aggregateCells(cells){
  const result=new Map();
  for(const [x,y,,,,count] of cells){const key=`${x},${y}`;if(!result.has(key))result.set(key,{x,y,count:0});result.get(key).count+=count;}
  return [...result.values()].sort((a,b)=>a.x-b.x||a.y-b.y);
}
export function selectResults(rows,{cohort='acc',rank='alliance',metric='accuracy',budget=100,probe='paper_default',group='all',query='',ascending=false}={}){
  const q=query.trim().toLowerCase();
  return rows.filter(row=>row.test_type===cohort&&row.target===rank&&row.budget===Number(budget)
    &&(probe==='paper_default'?['linear','image'].includes(row.probe):row.probe===probe)
    &&(group==='all'||row.group===group)
    &&(!q||[modelName(row.model),sourceName(row.source),row.model,row.source,row.group].join(' ').toLowerCase().includes(q))
    &&typeof row[metric]==='number'&&Number.isFinite(row[metric]))
    .sort((a,b)=>(ascending?a[metric]-b[metric]:b[metric]-a[metric])||rowKey(a).localeCompare(rowKey(b)));
}
export function filterTaxonomy(taxonomy,{rank='alliance',parent=null,query=''}={}){
  const q=query.trim().toLowerCase();
  return taxonomy.filter(label=>label.rank===rank&&(!parent||label.parent_id===parent)&&(!q||label.name.toLowerCase().includes(q)))
    .sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
}
export function resultsCsv(rows,snapshot='fixed-all-years-alliance-budget100'){
  const fields=['snapshot','test_type','target','budget','model','source','group','probe','n','seed_count','accuracy','accuracy_std','balanced_accuracy','balanced_accuracy_std','hierarchical_accuracy','hierarchical_accuracy_std','f1_macro','f1_macro_std'];
  function quote(value){let s=value===null||value===undefined?'':String(value);if(/^[=+@-]/.test(s))s=`'${s}`;return `"${s.replaceAll('"','""')}"`;}
  return [fields.map(quote).join(','),...rows.map(row=>fields.map(key=>quote(key==='snapshot'?snapshot:row[key])).join(','))].join('\r\n')+'\r\n';
}
