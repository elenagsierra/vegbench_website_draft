// Optional real-browser checks. Playwright may be installed outside this static site.
// VEG_BENCH_PLAYWRIGHT=/absolute/path/to/playwright/index.mjs node website/browser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve,extname} from 'node:path';
import {layoutSegments} from './dist/figure-model.mjs';
const moduleName=process.env.VEG_BENCH_PLAYWRIGHT;
let chromium;
try{({chromium}=await import(moduleName?pathToFileURL(moduleName).href:'playwright'));}catch{}
const dist=resolve(fileURLToPath(new URL('./dist/',import.meta.url)));
const types={'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.pdf':'application/pdf'};

test('linked figure works with pointer, keyboard, touch, mobile and repository paths',{skip:!chromium&&'Install Playwright or set VEG_BENCH_PLAYWRIGHT'},async()=>{
  const server=createServer(async(req,res)=>{
    try{
      const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/vegbench_website_draft\//,'/');
      let path=resolve(dist,'.'+pathname);if(path!==dist&&!path.startsWith(dist+'/'))throw new Error('Outside dist');
      if((await stat(path)).isDirectory())path=resolve(path,'index.html');
      res.setHeader('Content-Type',types[extname(path)]||'application/octet-stream');res.end(await readFile(path));
    }catch{res.writeHead(404);res.end('Not found');}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  try{
    for(const subpath of ['/','/vegbench_website_draft/']){
      const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      page.on('response',response=>{if(response.status()>=400&&/figure|imagery|california/.test(response.url()))errors.push(`${response.status()} ${response.url()}`);});
      await page.goto(`http://127.0.0.1:${server.address().port}${subpath}`);
      await page.locator('.alliance-card').first().waitFor({timeout:10000}).catch(async error=>{console.log('Browser errors:',errors);console.log(await page.locator('body').innerText());throw error;});
      assert.equal(await page.locator('.alliance-card').count(),4);
      const data=await page.evaluate(async()=>await(await fetch('./data/figure/figure.json')).json());
      assert.match(await page.locator('.gallery-overflow').innerText(),new RegExp(`${data.alliance_count-4} more alliances`));
      if(!data.coverage.ready)assert.match(await page.locator('.figure-blocked').innerText(),new RegExp(`${data.coverage.available} of ${data.coverage.required}`));
      assert.equal(await page.locator('.hierarchy-donut path').count(),data.nodes.length);
      assert.equal(await page.locator('.ring-key, .ring-direction').count(),0);
      assert.deepEqual(await page.locator('.level-guide textPath').allTextContents(),data.ranks);
      assert.equal(await page.locator('.level-guide-ring.is-active').count(),0);
      const hasAggregate=await page.locator('#results-body').count()>0;
      if(hasAggregate){
      assert.equal(await page.locator('#results-body tr').count(),32);
      assert.deepEqual(await page.locator('table:has(#results-body) thead th').allTextContents(),['Model','Model family','Accuracy ↕','Balanced ↕','Hierarchical ↕','Method']);
      assert.equal(await page.locator('#results-body .source-name').count(),0);
      assert.equal(await page.locator('#results-body tr:first-child td').count(),6);
      assert.ok(await page.locator('#results-body tr:first-child td:nth-child(2)').innerText());
      assert.ok(await page.locator('#results-body tr:first-child td:last-child .method-label').innerText());
      assert.ok((await page.locator('#results-body tr').first().boundingBox()).height<45);
      }
      assert.equal(await page.locator('iframe.banner').count(),0);
      await page.locator('.brand-logo').evaluate(image=>image.decode());
      assert.equal(await page.locator('.brand-heading').textContent(),'VegBench');
      assert.equal(await page.locator('.brand-name').evaluate(node=>getComputedStyle(node).userSelect),'text');
      assert.ok((await page.locator('.brand-heading').boundingBox()).width>=800);
      for(const width of [1280,1920]){
        await page.setViewportSize({width,height:1000});
        const figureBox=await page.locator('[data-paper-figure="overview"]').boundingBox();
        for(const section of ['#overview','#quickstart','#results','#data-citation']){
          const box=await page.locator(section).boundingBox();
          assert.ok(Math.abs(box.x-28)<1&&Math.abs(box.width-(width-56))<1);
          assert.ok(Math.abs(box.x-figureBox.x)<1&&Math.abs(box.width-figureBox.width)<1);
        }
      }
      await page.setViewportSize({width:1280,height:1000});
      const boxes=await page.locator('.figure-panels > div').evaluateAll(panels=>panels.map(panel=>{const r=panel.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width};}));
      assert.ok(boxes[1].width<boxes[0].width*.9);
      const selectionStyle=await page.locator('.figure-selection').evaluate(node=>({size:parseFloat(getComputedStyle(node).fontSize),weight:Number(getComputedStyle(node).fontWeight)}));
      assert.ok(selectionStyle.size>=16&&selectionStyle.weight>=650);
      const donutBox=await page.locator('.hierarchy-donut').boundingBox(),mapBox=await page.locator('.figure-map').boundingBox();
      const guideBox=await page.locator('.level-guide').boundingBox();
      const guideCenter={x:guideBox.x+guideBox.width/2-mapBox.x,y:guideBox.y+guideBox.height/2-mapBox.y};
      const guideRadius=guideBox.width*121/246;
      assert.ok(data.map.points.every(([x,y])=>Math.hypot(x*mapBox.width/data.map.width-guideCenter.x,y*mapBox.height/data.map.height-guideCenter.y)>guideRadius+1.45*mapBox.width/data.map.width));
      assert.ok(Math.abs(donutBox.height-mapBox.height)<1);
      assert.ok(Math.abs(donutBox.y-mapBox.y)<1);
      assert.equal(boxes.length,3);assert.ok(boxes.every(box=>Math.abs(box.y-boxes[0].y)<1));
      assert.ok(boxes[0].x<boxes[1].x&&boxes[1].x<boxes[2].x);
      assert.equal(await page.locator('.image-pair img').count(),8);
      assert.equal(await page.locator('.map-status').count(),0);
      assert.equal(await page.locator('[data-paper-figure="overview"] > figcaption').count(),0);
      if(data.coverage.ready)assert.equal(await page.locator('.figure-coverage').count(),0);
      assert.equal(await page.locator('.image-scale').count(),8);
      assert.equal(await page.locator('.image-scale-label').filter({hasText:/^50 m$/}).count(),4);
      assert.equal(await page.locator('.image-scale-label').filter({hasText:/^1 km$/}).count(),4);
      const scaleRatios=await page.locator('.image-thumbnail').evaluateAll(tiles=>tiles.map(tile=>tile.querySelector('.image-scale-line').getBoundingClientRect().width/tile.querySelector('img').getBoundingClientRect().width));
      scaleRatios.forEach((ratio,index)=>assert.ok(Math.abs(ratio-(index%2?1000/2240:50/134.4))<.01));
      const cards=await page.locator('.alliance-card').evaluateAll(cards=>cards.map(card=>{const r=card.getBoundingClientRect();return{x:r.x,y:r.y};}));
      assert.equal(new Set(cards.map(card=>Math.round(card.y))).size,2);
      assert.equal(new Set(cards.map(card=>Math.round(card.x))).size,2);
      assert.ok(await page.locator('.image-pair img').evaluateAll(images=>images.every(image=>image.getBoundingClientRect().width>=110&&image.getBoundingClientRect().width<=120)));
      await page.screenshot({path:'/tmp/vegbench-header-layout.png'});
      const tree=page.locator('#hierarchy-results');
      await tree.locator('.tree-score').first().waitFor();
      const measured=await page.evaluate(async()=>await(await fetch('./data/results-preview.json')).json());
      const firstNode=await tree.locator('tbody tr').first().getAttribute('data-result-node');
      const firstModel=measured.models.find(model=>measured.default_models.includes(model.id));
      const firstEntry=measured.cohorts.acc.values[firstNode][firstModel.id];
      assert.equal(await tree.locator('.tree-node-support').first().innerText(),` (n = ${firstEntry.n.toLocaleString()})`);
      const splitButton=await tree.locator('[data-tree-cohort=acc]').boundingBox();
      const metricButton=await tree.locator('[data-tree-metric=accuracy]').boundingBox();
      assert.ok(Math.abs(splitButton.y-metricButton.y)<1);
      assert.ok(Math.abs(splitButton.height-metricButton.height)<1);
      assert.equal(await tree.locator('.tree-score-std').first().innerText(),` ± ${(firstEntry.accuracy_std*100).toFixed(1)}`);
      assert.match(await tree.locator('.tree-seed-note').innerText(),/Mean ± sample SD over 3 seeds/);
      assert.equal(await tree.locator('.tree-score').filter({hasText:'NaN'}).count(),0);
      assert.equal(await tree.locator('.tree-preview-badge, .tree-heading, .tree-preview-note, .tree-actions').count(),0);
      assert.equal(await tree.locator('thead th').count(),8);
      assert.deepEqual(await tree.locator('.tree-model-name').allTextContents(),[
        'AlphaEarth','DINOv3-Sat · NAIP','OlmoEarth v1.3','TESSERA','DINOv3 · NAIP','ResNet-50 · NAIP','ViT-Large · NAIP']);
      assert.equal(await tree.locator('tbody').innerText().then(text=>text.includes('Unclassified formation class')),false);
      const initialRows=await tree.locator('tbody tr').count();
      for(let depth=0;depth<6;depth++){
        const toggle=tree.locator(`tr[data-depth="${depth}"] button[aria-expanded=false]`).first();
        if(await toggle.count())await toggle.click();
      }
      const rankStyles=await tree.locator('tbody').evaluate(body=>Array.from({length:7},(_,depth)=>{
        const row=body.querySelector(`tr[data-depth="${depth}"]`);
        return {label:row.querySelector('.tree-node-rank').textContent,
          backgrounds:[...row.children].map(cell=>getComputedStyle(cell).backgroundColor)};
      }));
      assert.equal(new Set(rankStyles.map(rank=>rank.backgrounds[0])).size,7);
      rankStyles.forEach((rank,depth)=>{
        assert.equal(rank.label,`${depth+1}${data.ranks[depth]}`);
        assert.equal(new Set(rank.backgrounds).size,1);
      });
      const expandedRows=await tree.locator('tbody tr').count();
      await tree.locator('[data-toggle-node]').first().click();
      const rootRows=await tree.locator('tbody tr').count();assert.ok(rootRows<expandedRows);
      await tree.locator('[data-toggle-node]').first().click();assert.ok(await tree.locator('tbody tr').count()>rootRows);
      const before=await tree.locator('.tree-score').allTextContents();
      await tree.getByRole('button',{name:'F1 score',exact:true}).click();
      assert.notDeepEqual(await tree.locator('.tree-score').allTextContents(),before);
      assert.equal(await tree.locator('.tree-score-std').first().innerText(),` ± ${(firstEntry.f1_std*100).toFixed(1)}`);
      await tree.getByRole('button',{name:'Stratified',exact:true}).click();
      assert.equal(await tree.locator('.tree-node-support').first().innerText(),` (n = ${measured.cohorts.strat.values[firstNode][firstModel.id].n.toLocaleString()})`);
      if(hasAggregate){
      assert.equal(await page.locator('[data-cohort=strat]').getAttribute('aria-pressed'),'true');
      assert.match(await page.locator('#result-context').innerText(),/4,578 eligible \/ 4,578/);
      await page.locator('[data-cohort=acc]').click();
      assert.equal(await tree.locator('[data-tree-cohort=acc]').getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('#result-rank').isEnabled(),true);
      assert.equal(await page.locator('#result-rank option').count(),7);
      await page.locator('#result-rank').selectOption('formation_class');
      assert.equal(await page.locator('#results-body tr').count(),32);
      assert.match(await page.locator('#result-context').innerText(),/Formation class.*9,875 eligible \/ 9,885/);
      assert.equal(await page.locator('#results-body tr:first-child td:nth-child(5)').innerText(),'—');
      await page.locator('#result-rank').selectOption('alliance');
      }else{
        assert.equal(await tree.locator('[data-tree-cohort=strat]').getAttribute('aria-pressed'),'true');
        await tree.getByRole('button',{name:'Accuracy assessment',exact:true}).click();
      }
      await tree.getByRole('searchbox').fill('Abies concolor');
      assert.ok(await tree.locator('tbody').innerText().then(text=>text.includes('Abies concolor')));
      await tree.getByRole('searchbox').fill('xyz unmatched');assert.equal(await tree.locator('tbody tr').count(),0);
      await tree.getByRole('searchbox').fill('');
      await tree.locator('.tree-model-menu summary').click();await tree.locator('input[type=checkbox]').first().uncheck();
      assert.equal(await tree.locator('thead th').count(),7);
      await tree.locator('input[type=checkbox]').first().check();await tree.locator('.tree-model-menu summary').click();
      await tree.getByRole('button',{name:'Accuracy',exact:true}).click();
      await tree.screenshot({path:'/tmp/vegbench-results-explorer.png'});
      await tree.getByRole('searchbox').fill('Abies concolor');
      await page.setViewportSize({width:1920,height:1000});
      await tree.screenshot({path:'/tmp/vegbench-results-levels.png'});
      await tree.getByRole('searchbox').fill('');
      await page.setViewportSize({width:1280,height:1000});

      const leaf=data.nodes.find(node=>node.depth===6&&node.name==='Abies concolor');
      const root=data.nodes.find(node=>node.depth===0&&leaf.path[0]===node.name);
      await page.locator('.hierarchy-donut').scrollIntoViewIfNeeded();
      const arc=layoutSegments(data.nodes).find(node=>node.id===leaf.id);
      const hit=await page.locator(`[data-node="${leaf.id}"]`).evaluate((path,arc)=>{
        const angle=(arc.start+arc.end)/2,radius=75.5+arc.depth*24;
        const p=new DOMPoint(Math.cos(angle)*radius,Math.sin(angle)*radius).matrixTransform(path.getScreenCTM());
        return{x:p.x,y:p.y};
      },arc);
      assert.ok(hit);await page.mouse.move(hit.x,hit.y);
      await page.waitForFunction(id=>document.querySelector('#figure-node').value===id,leaf.id);
      await page.waitForFunction(()=>document.querySelectorAll('.alliance-card').length===1);
      assert.equal(await page.locator('.level-guide-ring.is-active').getAttribute('data-level'),'6');
      const mapped=data.map.points.filter(point=>point[2]===leaf.id).length;
      await page.waitForFunction(count=>document.querySelector('.figure-map canvas').getAttribute('aria-label').startsWith(`${count} matching`),mapped);
      await page.locator('.image-hierarchy-details summary').click();
      assert.equal(await page.locator('.image-hierarchy li:visible').count(),7);
      await page.locator('.image-hierarchy-details summary').click();
      await page.mouse.move(0,0);assert.equal(await page.locator('#figure-node').inputValue(),leaf.id);
      const image=page.locator('.image-pair img').first();await image.scrollIntoViewIfNeeded();
      await image.evaluate(img=>img.decode());assert.equal(await image.evaluate(img=>img.naturalWidth),224);
      await page.locator('#figure-node').selectOption(root.id);
      await page.waitForFunction(()=>document.querySelectorAll('.alliance-card').length===4);
      const rootSegment=page.locator(`[data-node="${root.id}"]`);await rootSegment.focus();await page.keyboard.press('ArrowDown');
      assert.notEqual(await page.locator('#figure-node').inputValue(),root.id);
      await page.keyboard.press('ArrowUp');assert.equal(await page.locator('#figure-node').inputValue(),root.id);
      assert.equal(await page.locator('.level-guide-ring.is-active').getAttribute('data-level'),'0');
      await page.keyboard.press('Escape');assert.equal(await page.locator('#figure-node').inputValue(),'');
      assert.equal(await page.locator('.level-guide-ring.is-active').count(),0);
      if(data.coverage.missing.length){
        const missing=data.nodes.find(node=>node.depth===6&&node.name===data.coverage.missing[0]);
        await page.locator('#figure-node').selectOption(missing.id);await page.locator('.image-unavailable').first().waitFor();
        assert.equal(await page.locator('.image-unavailable').count(),2);
      }
      await page.locator('.figure-reset').click();await page.waitForFunction(()=>document.querySelectorAll('.alliance-card').length===4);
      await page.locator('.figure-panels').screenshot({path:'/tmp/vegbench-desktop-figure.png'});
      for(const width of [390,320]){
        await page.setViewportSize({width,height:844});
        await page.locator('.donut-panel > .level-guide').waitFor();
        assert.equal(await page.locator('.figure-map > .level-guide').count(),0);
        const main=await page.locator('.hierarchy-donut').boundingBox(),key=await page.locator('.level-guide').boundingBox();
        assert.ok(key.x>=main.x+main.width);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
      }
      await page.setViewportSize({width:1280,height:1000});
      await page.locator('.figure-map > .level-guide').waitFor();
      await page.setViewportSize({width:390,height:844});
      await page.locator('.donut-panel > .level-guide').waitFor();
      await page.screenshot({path:'/tmp/vegbench-desktop.png',fullPage:true});
      assert.deepEqual(errors,[]);await page.close();
    }
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const page=await context.newPage();await page.goto(`http://127.0.0.1:${server.address().port}/vegbench_website_draft/`);
    const segment=page.locator('.hierarchy-donut path').first();await segment.waitFor();await segment.scrollIntoViewIfNeeded();
    const touchData=await page.evaluate(async()=>await(await fetch('./data/figure/figure.json')).json());
    const touchArc=layoutSegments(touchData.nodes)[0];
    const touch=await segment.evaluate((path,arc)=>{
      const angle=(arc.start+arc.end)/2,radius=75.5;
      const p=new DOMPoint(Math.cos(angle)*radius,Math.sin(angle)*radius).matrixTransform(path.getScreenCTM());
      return{x:p.x,y:p.y};
    },touchArc);
    await page.touchscreen.tap(touch.x,touch.y);
    assert.notEqual(await page.locator('#figure-node').inputValue(),'');
    assert.equal(await page.locator('.donut-panel > .level-guide .is-active').count(),1);
    await page.screenshot({path:'/tmp/vegbench-mobile.png',fullPage:true});
    await context.close();
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
