import {createScaleBar} from './figure.mjs';

// Figure 5. Only the current examples are requested, even on a fast pointer sweep.
const root = document.querySelector('#recall-figure');
const dataURL = new URL('./data/recall/recall.json', import.meta.url);
const percent = value => (100 * value).toFixed(1) + '%';
const config = {
  a: {title:'Annualized GeoFMs vs. NAIP models', label:'NAIP', axis:'NAIP image model recall (top 3 models)', initial:'Arthrocnemum subterminale'},
  b: {title:'Annualized GeoFMs vs. expert maps', label:'Expert map', axis:'Expert map recall', initial:'Adenostoma sparsifolium'}
};

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(cls, text) {
  const node = el('button', cls, text);
  node.type = 'button';
  return node;
}
function svg(tag, attrs, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}
function scatter(key, rows, colors, select) {
  const x = v => 62 + 330*v, y = v => 346 - 330*v;
  const plot = svg('svg', {class:'rc-plot', viewBox:'0 0 414 400', tabindex:0, role:'group',
    'aria-label':config[key].title + '. Use arrow keys to explore alliances, Enter to pin and Escape to reset.'});
  for (let i = 0; i <= 5; i++) {
    const v = i / 5, label = i*20 + '%';
    plot.append(svg('path', {class:'rc-grid', d:`M${x(v)} 16V346 M62 ${y(v)}H392`}),
      svg('text', {x:x(v), y:369, 'text-anchor':'middle'}, label),
      svg('text', {x:48, y:y(v)+4, 'text-anchor':'end'}, label));
  }
  plot.append(svg('path', {class:'rc-equal', d:'M62 346L392 16'}),
    svg('text', {class:'rc-axis', x:227, y:393, 'text-anchor':'middle'}, config[key].axis),
    svg('text', {class:'rc-axis', transform:'translate(13 181) rotate(-90)', 'text-anchor':'middle'}, 'Annualized GeoFM recall'));
  const bars = svg('g', {class:'rc-bars'}), dots = svg('g', {class:'rc-dots'});
  const marks = rows.map(r => {
    const cx = x(r.x), cy = y(r.y), color = colors[r.formation][1];
    let d = `M${cx} ${y(r.yRange[0])}V${y(r.yRange[1])}`;
    if (r.xRange) d += ` M${x(r.xRange[0])} ${cy}H${x(r.xRange[1])}`;
    const bar = svg('path', {stroke:color, d});
    const dot = svg('circle', {cx, cy, r:.78*Math.sqrt(9+1.6*Math.sqrt(r.points.length)), fill:color});
    bars.append(bar);
    dots.append(dot);
    return {cx, cy, bar, dot};
  });
  const ring = svg('circle', {class:'rc-ring', r:9});
  plot.append(bars, dots, ring);
  let index;
  function hit(event) {
    const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(plot.getScreenCTM().inverse());
    let nearest = -1, limit = event.pointerType === 'touch' ? 21 : 11;
    marks.forEach(({cx, cy}, i) => {
      const dist = Math.hypot(pt.x - cx, pt.y - cy);
      // Prefer the paper example when several alliances have identical means.
      if (dist < limit || (dist === limit && rows[i].name === 'Pinus attenuata')) {
        nearest = i;
        limit = dist;
      }
    });
    return nearest;
  }
  plot.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const i = hit(event);
    plot.style.cursor = i >= 0 ? 'pointer' : '';
    if (i >= 0) select(i, 'preview');
  });
  plot.addEventListener('click', event => {
    const i = hit(event);
    if (i >= 0) select(i, 'pin');
  });
  plot.addEventListener('keydown', event => {
    const step = {ArrowLeft:-1, ArrowUp:-1, ArrowRight:1, ArrowDown:1}[event.key];
    if (step) select((index + step + rows.length) % rows.length, 'browse');
    else if (event.key === 'Enter' || event.key === ' ') select(index, 'pin');
    else return;
    event.preventDefault();
  });
  return {plot, update(i, dim) {
    plot.classList.toggle('rc-dim', dim);
    if (index === i) return;
    if (index !== undefined) {
      marks[index].bar.classList.remove('rc-current');
      marks[index].dot.classList.remove('rc-current');
    }
    index = i;
    const {cx, cy, dot, bar} = marks[i];
    ring.setAttribute('cx', cx);
    ring.setAttribute('cy', cy);
    for (const mark of [bar, dot]) {
      mark.classList.add('rc-current');
      mark.parentNode.append(mark);
    }
  }};
}

function surveyMap(data) {
  const panel = el('div','rc-center');
  const map = el('div','rc-map'), boundary = el('img'), canvas = el('canvas');
  boundary.src = new URL('./data/figure/california.svg', import.meta.url);
  boundary.alt = '';
  const [w, h] = data.size;
  map.style.aspectRatio = w + '/' + h;
  canvas.setAttribute('role','img');
  const name = el('div','rc-focus-name');
  map.append(boundary, canvas);
  panel.append(el('h4',null,'VegBench test surveys'), name, map);
  let key, selection;
  function draw() {
    if (!map.clientWidth || !selection) return;
    const ratio = window.devicePixelRatio || 1;
    const width = map.clientWidth, height = width*h/w, scale = width/w;
    canvas.width = Math.round(width*ratio);
    canvas.height = Math.round(height*ratio);
    const ctx = canvas.getContext('2d');
    ctx.scale(ratio, ratio);
    function points(r, active) {
      ctx.fillStyle = data.formations[r.formation][1];
      ctx.globalAlpha = active ? .98 : key ? .065 : .14;
      const radius = active ? 2.8 : Math.max(.82, scale*1.5);
      for (const [x,y] of r.points) {
        ctx.beginPath();
        ctx.arc(x*scale, y*scale, radius, 0, Math.PI*2);
        if (active) { ctx.strokeStyle='white'; ctx.lineWidth=2; ctx.stroke(); }
        ctx.fill();
      }
    }
    for (const r of data[key || 'a']) points(r, false);
    for (const [,r] of selection) points(r, true);
    ctx.globalAlpha = 1;
    // Leader lines separate sites that fall within a few pixels of each other.
    const labels = [];
    for (const [k,r] of selection) r.examples.forEach(({point}, i) => {
      const [x,y] = point.map(v => v*scale);
      const label = k.toUpperCase() + (r.examples.length > 1 ? i+1 : '');
      let u, v;
      for (const angle of [-.8, 2.35, -2.35, .8, 0, Math.PI, -Math.PI/2, Math.PI/2]) {
        u = x + Math.cos(angle)*35;
        v = y + Math.sin(angle)*35;
        if (u>14 && u<width-14 && v>14 && v<height-14 &&
            labels.every(p => Math.hypot(p.u-u,p.v-v)>28)) break;
      }
      labels.push({x,y,u,v,label});
    });
    for (const {x,y,u,v,label} of labels) {
      ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(u,v);
      ctx.strokeStyle='white'; ctx.lineWidth=3.5; ctx.stroke();
      ctx.strokeStyle='#173f2a'; ctx.lineWidth=1.4; ctx.stroke();
      ctx.beginPath(); ctx.arc(x,y,5,0,Math.PI*2);
      ctx.strokeStyle='white'; ctx.lineWidth=4; ctx.stroke();
      ctx.strokeStyle='#173f2a'; ctx.lineWidth=2; ctx.stroke();
      ctx.beginPath(); ctx.arc(u,v,12,0,Math.PI*2);
      ctx.fillStyle='#133f26'; ctx.fill();
      ctx.strokeStyle='white'; ctx.lineWidth=1.5; ctx.stroke();
      ctx.fillStyle='white'; ctx.font='bold 11px sans-serif';
      ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(label,u,v+.5);
    }
  }
  new ResizeObserver(draw).observe(map);
  return {panel, update(active, selected) {
    key = active;
    selection = key ? [[key, selected[key]]] : Object.entries(selected);
    name.textContent = key ? selected[key].name : '';
    canvas.setAttribute('aria-label', selection.map(([k,r]) =>
      `Panel ${k.toUpperCase()}, ${r.name}, ${r.points.length} highlighted surveys, ${r.examples.length} pictured`).join('. '));
    draw();
  }};
}

function predictions(key, example, models, site) {
  const report = el('div','rc-predictions');
  report.setAttribute('role','group');
  report.setAttribute('aria-label','Survey ' + site + ' predictions');
  function result(label, correct, detail) {
    const line = el('div','rc-result');
    const status = el('strong',correct ? 'rc-yes' : 'rc-no',correct ? 'Correct' : 'Incorrect');
    line.title = detail;
    line.append(el('span',null,label), status);
    if (key === 'a') line.append(el('small',null,detail));
    else line.append(el('span','sr-only',' ' + detail));
    report.append(line);
  }
  for (const model of models) {
    const count = example.hits[model];
    result(model, count >= 2, count + ' of 3 seeds correct');
  }
  if (key === 'b') {
    const map = example.tiles[1];
    result('Expert map',map.correct,'Mapped as ' + map.mapped);
  }
  return report;
}

function gallery(key, row, enlarge, models) {
  const strip = el('div','rc-strip');
  // The saved tiles are NAIP-first. Keep their original indices for metadata.
  const order = key === 'a' ? [1,2,3,0] : [0,1];
  const labels = key === 'a' ? ['NAIP', 'February', 'June', 'October'] : ['NAIP','Expert map'];
  row.examples.forEach((example, i) => {
    const group = el('div','rc-set');
    const site = key.toUpperCase() + (row.examples.length > 1 ? i+1 : '');
    group.append(predictions(key,example,models,site));
    for (const j of order) {
      const tile = example.tiles[j];
      const cell = el('div','rc-cell');
      const label = labels[j];
      const isSentinel = key === 'a' && j > 0;
      if (!tile) cell.append(el('span','rc-missing','Unavailable'));
      else {
        const isMap = tile.correct !== undefined;
        const info = isSentinel ? ['Sentinel-2', label] : [label];
        if (tile.paper && key === 'b') info.push('Figure 5');
        if (isMap) info.push('Mapped as ' + tile.mapped);
        if (tile.dates) {
          const visible = tile.coverage > 0 && tile.coverage < .1 ? '<0.1' : tile.coverage;
          info.push(tile.dates.join(' / '), visible + '% visible');
        }
        const description = info.filter(Boolean).join(' · ');
        const thumb = button('rc-thumb');
        if (tile.paper) thumb.classList.add('rc-paper');
        if (tile.coverage === 0) thumb.classList.add('rc-masked');
        thumb.title = description;
        thumb.setAttribute('aria-label','Enlarge ' + row.name + ' · ' + description);
        const img = el('img');
        img.alt = description;
        img.src = new URL(tile.file, dataURL);
        img.addEventListener('error', () => thumb.replaceWith(el('span','rc-missing','Unavailable')));
        thumb.append(img);
        if (isMap) thumb.classList.add('rc-expert');
        thumb.onclick = () => enlarge(row.name, thumb, tile);
        cell.append(thumb);
      }
      if (key === 'b' && j === 0) cell.append(el('span','rc-site',site));
      const caption = el('div','rc-caption');
      if (isSentinel) {
        caption.append(el('span','rc-sensor-full','Sentinel-2 ' + label.slice(0,3)),
                       el('span','rc-sensor-short','S2 ' + label));
      } else caption.textContent = label;
      if (tile?.color) {
        const swatch = el('i','rc-swatch');
        swatch.style.background = tile.color;
        swatch.title = row.name;
        caption.prepend(swatch);
      }
      cell.append(caption);
      group.append(cell);
    }
    strip.append(group);
  });
  return strip;
}

function zoomTitle(name, tile) {
  if (tile.correct === undefined) return el('h4',null,name);

  const title = el('h4','rc-map-key');
  function entry(label, alliance, color) {
    const item = el('span','rc-map-entry');
    const swatch = el('i','rc-swatch');
    if (color) swatch.style.background = color;
    else swatch.classList.add('rc-absent');
    item.append(el('span','rc-map-source',label), swatch, el('span',null,alliance));
    title.append(item);
  }
  if (tile.correct) entry('Expert map and field survey', name, tile.mappedColor);
  else {
    entry('Expert map alliance at survey point', tile.mapped, tile.mappedColor);
    entry('Field recorded alliance at survey point', name, tile.color);
  }
  return title;
}

function render(data) {
  const mobile = matchMedia('(max-width: 940px)');
  const grid = el('div','rc-grid-layout');
  const switches = el('div','rc-switches');
  const map = surveyMap(data), panels = {}, selected = {};
  const dialog = el('dialog','rc-dialog');
  dialog.setAttribute('aria-label','Survey imagery');
  function enlarge(name, thumb, tile) {
    const close = button('rc-action','Close');
    close.onclick = () => dialog.close();
    const image = el('div',thumb.className);
    image.append(thumb.firstChild.cloneNode(), createScaleBar(tile.meters));
    dialog.replaceChildren(close, zoomTitle(name,tile), image);
    dialog.showModal();
  }
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  const toolbar = el('div','rc-tools');
  const unpin = button('rc-action','Unpin');
  unpin.onclick = () => { pinned = false; update(); };
  const reset = button('rc-action','Reset figure');
  toolbar.append(unpin, reset);
  const controls = el('div','rc-models');
  const pickers = [];
  for (const [source, label] of [['global','Annualized GeoFM'],['naip','NAIP image model']]) {
    const field = el('label',null,label);
    const picker = el('select','rc-model');
    for (const model of data.models[source]) picker.add(new Option(model,model));
    picker.onchange = () => {
      for (const [key,p] of Object.entries(panels)) refreshGallery(key,p);
    };
    pickers.push(picker);
    field.append(picker);
    controls.append(field);
  }
  controls.append(toolbar);
  function refreshGallery(key,p) {
    clearTimeout(p.timer);
    p.images.replaceChildren(gallery(key,selected[key],enlarge,pickers.map(picker => picker.value)));
  }
  let active, pinned;
  function update() {
    const focus = active || (mobile.matches ? 'a' : null);
    for (const [key,p] of Object.entries(panels)) {
      const row = selected[key];
      p.node.hidden = mobile.matches && key !== focus;
      p.toggle.setAttribute('aria-pressed', String(key === focus));
      p.chart.update(data[key].indexOf(row), active === key);
    }
    unpin.hidden = !pinned;
    map.update(focus, selected);
  }
  function show(key, row, immediate) {
    const p = panels[key];
    selected[key] = row;
    // Exact ties cannot be distinguished with a pointer, even when zoomed.
    const tied = data[key].filter(r => Math.abs(r.x-row.x)<1e-10 && Math.abs(r.y-row.y)<1e-10);
    if (tied.length > 1 || p.tied) {
      p.tied = tied.length > 1;
      const group = el('optgroup');
      group.label = tied.length + ' alliances at this point';
      const rest = el('optgroup');
      rest.label = 'Other alliances';
      data[key].forEach((r, i) => (tied.includes(r) ? group : rest).append(p.options[i]));
      if (p.tied) p.menu.replaceChildren(group,rest);
      else p.menu.replaceChildren(...p.options);
    }
    p.menu.value = row.name;
    p.menu.title = row.name;
    p.menu.style.borderLeftColor = data.formations[row.formation][1];
    p.stats.replaceChildren();
    const [yLabel,xLabel] = key === 'a' ? ['Annualized GeoFM avg.', 'NAIP image model avg.']
                                       : ['Annualized GeoFMs', 'Expert map'];
    for (const [name, value, range] of [[yLabel,row.y,row.yRange],[xLabel,row.x,row.xRange]]) {
      const item = el('span',null,name+' ');
      item.append(el('strong',null,percent(value)));
      if (range) item.title = 'Model range ' + range.map(percent).join(' – ');
      p.stats.append(item);
    }
    const count = el('span','rc-count','Test surveys ');
    count.append(el('strong',null,row.points.length));
    count.title = row.training + ' training surveys';
    p.stats.append(count);
    p.status.textContent = [row.name,...Array.from(p.stats.children, item => item.textContent)].join(', ');
    clearTimeout(p.timer);
    const refresh = () => refreshGallery(key,p);
    if (immediate) refresh();
    else p.timer = setTimeout(refresh, 70);
  }
  function choose(key, i, mode) {
    if (mode === 'preview' && pinned) return;
    const row = data[key][i];
    const same = selected[key] === row && active === key;
    if (same && mode === 'preview') return;
    pinned = mode === 'pin' ? !(same && pinned) : mode === 'menu';
    active = key;
    if (!same || mode === 'menu') show(key, row, mode !== 'preview');
    update();
  }
  for (const key of ['a','b']) {
    const cfg = config[key], rows = data[key], letter = key.toUpperCase();
    const node = el('div','rc-side rc-'+key);
    const title = el('h4',null,cfg.title);
    title.prepend(el('span','rc-letter',letter));
    title.append(el('span','rc-total',rows.length+' alliances'));
    const menu = el('select','rc-alliance');
    menu.setAttribute('aria-label','Panel '+letter+' alliance');
    for (const r of rows) menu.add(new Option(r.name,r.name));
    const options = [...menu.options];
    menu.onchange = () => choose(key, rows.findIndex(r => r.name === menu.value), 'menu');
    const stats = el('div','rc-stats'), images = el('div','rc-images');
    const status = el('span','sr-only');
    status.setAttribute('aria-live','polite');
    const chart = scatter(key, rows, data.formations, (i,mode) => choose(key,i,mode));
    const toggle = button('rc-action', letter + ' · ' + cfg.label);
    toggle.onclick = () => { active = key; pinned = false; update(); };
    switches.append(toggle);
    node.append(title, menu, stats, status, images, chart.plot);
    panels[key] = {node, menu, options, stats, status, images, chart, toggle};
  }
  const legend = el('div','rc-legend');
  for (const [name,color] of data.formations) {
    const item = el('span',null,name), mark = el('i','rc-swatch');
    mark.style.background = color;
    item.prepend(mark);
    legend.append(item);
  }
  const caption = el('figcaption','rc-notes');
  const details = el('details');
  details.append(el('summary',null,'How to read the plots, map and imagery'),
    el('p',null,'Hover over a point to explore an alliance. Click or tap a point to pin it, or choose an alliance from either menu. Select another point to change the selection or choose Unpin to resume hovering. Click or tap an image to enlarge it. Clicking reset figure resets the figure to the original default alliances and models.'),
    el('p',null,'Each point represents an alliance with at least five test surveys. Larger points indicate more surveys. Panel A uses the combined test set. Panel B uses accuracy assessment surveys with expert maps. Above the diagonal, annualized GeoFMs have higher recall. Recall is averaged over three seeds per model, then over the three models in each grouping. Bars show the lowest and highest model recalls for that alliance. Expert map recall comes directly from the mapped labels. The model dropdown menus change which models are being compared for the pictured surveys. For each deep model, "Correct" means at least two of three training runs predicted the correct alliance for that survey.'),
    // el('p',null,''),
    el('p',null,'The letters on the California map mark the pictured surveys. Where available, Panel B shows a survey with only one mapped alliance present in the 135 m NAIP image data (B1), plus a survey with several mapped alliances present in the NAIP image data (B2). The expert map is correct when the label at the center dot matches that alliance. Enlarge an expert map to compare the alliance at the center dot with the field survey. A striped gray swatch means no polygon in the image shows the surveyed alliance.'),
    el('p',null,'Panel A shows February, June and October Sentinel-2 imagery followed by NAIP imagery. Panel B shows only NAIP imagery to enable easier visual comparison to the fine-scale expert maps. Hatching in the remote sensing imagery indicates pixels masked by clouds.'));
  caption.append(details);
  grid.append(panels.a.node, map.panel, panels.b.node);
  map.panel.append(legend);
  root.replaceChildren(controls, switches, grid, caption, dialog);
  function restore() {
    for (const picker of pickers) picker.selectedIndex = 0;
    active = null;
    pinned = false;
    for (const key of ['a','b']) show(key,data[key].find(r => r.name === config[key].initial),true);
    update();
  }
  reset.onclick = restore;
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !dialog.open) restore();
  });
  mobile.addEventListener('change', update);
  restore();
}

async function initialize() {
  const response = await fetch(dataURL);
  if (!response.ok) throw new Error('Figure 5 data unavailable');
  render(await response.json());
}
if (root) initialize().catch(error => {
  root.replaceChildren(el('p','load-error','The interactive recall plots could not load. Reload the page to try again.'));
  console.error(error);
});
