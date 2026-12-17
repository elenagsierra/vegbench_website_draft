"""Build deterministic, explicitly illustrative scores for the results design preview.

Run: python3 website/build_results_preview.py
Uses the published hierarchy, not prediction outputs. No research inputs required.
"""
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
folder = HERE/'dist/data'
figure = json.loads((folder/'figure/figure.json').read_text())
benchmark = json.loads((folder/'benchmark.json').read_text())
models = []
for model_id, name in [('alphaearth','AlphaEarth'),('dinov3_sat','DINOv3'),('clay_naip','Clay · NAIP'),('olmoearth_v1_3','OlmoEarth'),('tessera_v1','TESSERA'),('clay_sentinel','Clay · Sentinel')]:
    source = next(row for row in benchmark['results'] if row['model']==model_id)
    models.append(dict(id=model_id,name=name,family=source['group']))
nodes = [{key:n[key] for key in ['id','parent','name','depth','count','color']} for n in figure['nodes']]
values = {}
for node in nodes:
    values[node['id']] = {}
    for model in models:
        raw = hashlib.sha256((node['id']+model['id']).encode()).digest()
        accuracy = round(.25+raw[0]/255*.62,3)
        values[node['id']][model['id']] = {'accuracy':accuracy,'f1':round(max(.05,accuracy-.12+raw[1]/255*.15),3)}
payload = dict(schema_version=1,score_kind='illustrative',description='Synthetic scores for interface design only. These are not measured model results.',
               hierarchy_sha256=hashlib.sha256((folder/'figure/figure.json').read_bytes()).hexdigest(),
               ranks=figure['ranks'],models=models,nodes=nodes,values=values)
(folder/'results-preview.json').write_text(json.dumps(payload,separators=(',',':'),ensure_ascii=False)+'\n')
print(f'Wrote illustrative scores for {len(nodes)} hierarchy nodes and {len(models)} model columns.')
