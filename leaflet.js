/* ===== CSV utils ===== */
function detectDelimiter(firstLine){ const c=ch=>firstLine.split(ch).length-1; let best=",",max=0;
  for(const d of [",",";","\t"]){ const n=c(d); if(n>max){max=n; best=d;} } return best; }
function splitDSVLine(line,delim){ const out=[]; let cur="",inQ=false;
  for(let i=0;i<line.length;i++){ const ch=line[i];
    if(ch==='\"'){ if(inQ&&line[i+1]==='\"'){cur+='\"'; i++;} else inQ=!inQ; }
    else if(ch===delim&&!inQ){ out.push(cur); cur=""; }
    else cur+=ch;
  } out.push(cur); return out; }
function parseCSV(text){
  text=text.replace(/\r\n/g,"\n").replace(/\r/g,"\n");
  const lines=text.split("\n").filter(l=>l.length); if(lines.length<2) throw new Error("Too few lines.");
  const delim=detectDelimiter(lines[0]); const header=splitDSVLine(lines[0],delim); const rows=[];
  for(let i=1;i<lines.length;i++){ const cells=splitDSVLine(lines[i],delim); if(cells.length!==header.length) continue;
    const o={}; for(let j=0;j<header.length;j++) o[header[j]]=cells[j]; rows.push(o); }
  return {rows, header};
}
function detectCols(cols){
  const lower=cols.map(c=>c.toLowerCase());
  const find=names=>{ for(const n of names){ const i=lower.indexOf(n); if(i>=0) return cols[i]; } return null; };
  let lat=find(["lat","latitude"])||cols.find(c=>c.toLowerCase().includes("lat"));
  let lon=find(["lon","lng","longitude"])||cols.find(c=>/lon|lng/.test(c.toLowerCase()));
  let id =find(["id","route_id","trackid","tempid"])||cols.find(c=>/id$/i.test(c))||cols[0];
  return {lat, lon, id};
}

/* ===== Leaflet setup ===== */
const map = L.map('map', { zoomControl: true, preferCanvas: true });

// basemaps（crossOrigin 以便导出 PNG）
const tilesOSM   = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  { attribution:'© OpenStreetMap', crossOrigin:true });
const tilesLight = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
  { attribution:'© OpenStreetMap, © CARTO', crossOrigin:true });

tilesLight.addTo(map);
map.setView([37.7749, -122.4194], 12);

// panes
map.createPane('routes'); map.getPane('routes').style.zIndex = 450;
map.createPane('dots');   map.getPane('dots').style.zIndex   = 460;
map.createPane('anim');   map.getPane('anim').style.zIndex   = 700;
map.createPane('callouts'); map.getPane('callouts').style.zIndex = 720;
map.getPane('routes').classList.add('leaflet-routes-pane');

const groupLines    = L.layerGroup([], { pane:'routes' }).addTo(map);
const groupDots     = L.layerGroup([], { pane:'dots'   }).addTo(map);
const groupCallouts = L.layerGroup([], { pane:'callouts' }).addTo(map);
let heatLayer = null;

let gRaw={rows:[],header:[]}, gCols={lat:null,lon:null,id:null};
let routes=new Map();     // id -> [[lat,lon],...]
let allPts=[];            // [[lat,lon],...]
let anim=null;            // {timer, marker, snake}

/* ===== DOM helpers ===== */
const $ = s => document.querySelector(s);
function setStatus(msg){ $('#status').textContent = msg; }
function setPanel(show){ const p=$('#meta'), chip=$('#togglePanel'); if(show){p.classList.remove('collapsed'); chip.textContent='Hide panel';} else {p.classList.add('collapsed'); chip.textContent='Show panel';} }

/* ===== UI wiring ===== */
$('#hideBtn').addEventListener('click', ()=> setPanel(false));
$('#togglePanel').addEventListener('click', ()=>{ const hidden=$('#meta').classList.contains('collapsed'); setPanel(hidden); });
document.addEventListener('keydown', e=>{ if(e.key.toLowerCase()==='h'){ const hidden=$('#meta').classList.contains('collapsed'); setPanel(hidden); } });

$('#baseSel').addEventListener('change', e=>{
  const v=e.target.value; if(v==='osm'){ map.removeLayer(tilesLight); tilesOSM.addTo(map); } else { map.removeLayer(tilesOSM); tilesLight.addTo(map); }
});

$('#fileInput').addEventListener('change', (e)=>{
  const f=e.target.files?.[0]; if(!f) return;
  setStatus(`Reading ${f.name}…`);
  const r=new FileReader();
  r.onerror=err=>setStatus('读取失败：'+err.message);
  r.onload=()=>{
    try{
      let text=r.result; if(text.charCodeAt && text.charCodeAt(0)===0xFEFF) text=text.slice(1);
      gRaw=parseCSV(text); autoFillSelectors(gRaw.header); applyParse(); setPanel(true);
      setStatus(`✅ 解析成功：${allPts.length.toLocaleString()} points / ${routes.size.toLocaleString()} routes`);
    }catch(err){ console.error(err); setStatus('CSV 解析失败：'+err.message); }
  };
  r.readAsText(f);
});

function autoFillSelectors(cols){
  const {lat,lon,id}=detectCols(cols); gCols={lat,lon,id};
  const fill=(sel,pick)=>{ const el=$(sel); el.innerHTML='<option value="">auto</option>'; cols.forEach(c=>{ const o=document.createElement('option'); o.value=c; o.textContent=c; if(c===pick) o.selected=true; el.appendChild(o); }); };
  fill('#latSel',lat); fill('#lonSel',lon); fill('#idSel',id);
  $('#cols').textContent=`Detected → lat="${lat}", lon="${lon}", id="${id}"。如有误可手动更改后点 Apply。`;
}
$('#reparse').addEventListener('click', ()=>{ if(!gRaw.rows.length) return; applyParse(); });

$('#clear').addEventListener('click', ()=>{
  routes.clear(); allPts=[]; groupLines.clearLayers(); groupDots.clearLayers(); groupCallouts.clearLayers();
  if(heatLayer){map.removeLayer(heatLayer); heatLayer=null;}
  $('#routeSelect').innerHTML='<option value="">—</option>'; $('#ptCount').textContent='0'; $('#rtCount').textContent='0';
  stopAnim(); setStatus('Cleared.');
});

$('#opacity').addEventListener('input', drawAll);

$('#toggleHeat').addEventListener('click', ()=>{
  if(heatLayer){ map.removeLayer(heatLayer); heatLayer=null; }
  else{
    const heatPts = allPts.map(p=>[p[0], p[1], 1]);
    heatLayer = L.heatLayer(heatPts, { radius:18, blur:15, maxZoom:17, minOpacity:0.15, pane:'routes' });
    heatLayer.addTo(map);
  }
});

/* callouts 预览与导出按钮 */
$('#previewCallouts').addEventListener('click', ()=> renderCallouts());
$('#exportOverlay').addEventListener('click', ()=> exportOverlayPNG());

/* ===== Parse -> routes & preview ===== */
function applyParse(){
  const rows=gRaw.rows;
  const latCol=$('#latSel').value||gCols.lat;
  const lonCol=$('#lonSel').value||gCols.lon;
  const idCol =$('#idSel').value||gCols.id;
  if(!latCol||!lonCol){ setStatus('❌ 未识别到 lat/lon 列，请手动选择。'); return; }

  routes.clear(); allPts.length=0;
  rows.forEach(r=>{
    const a=+r[latCol], b=+r[lonCol]; const rid=(r[idCol]??'route_1').toString();
    if(Number.isFinite(a)&&Number.isFinite(b)){ allPts.push([a,b]); if(!routes.has(rid)) routes.set(rid, []); routes.get(rid).push([a,b]); }
  });

  $('#ptCount').textContent=allPts.length.toLocaleString();
  $('#rtCount').textContent=routes.size.toLocaleString();

  drawAll(); previewDots(); populateRouteSelect();
  if(allPts.length) fitToPoints(allPts);

  const top=getTopRouteId();
  if(top){ $('#routeSelect').value=top; setStatus(`已选中最长路线：${top}（${routes.get(top).length} pts）`); }
}

function previewDots(){
  groupDots.clearLayers();
  allPts.slice(0,300).forEach(p=>{
    L.circleMarker(p, { radius:3, color:'#7dd3fc', fillColor:'#7dd3fc', fillOpacity:0.9, opacity:0.9, pane:'dots' }).addTo(groupDots);
  });
}
function drawAll(){
  groupLines.clearLayers(); const opacity=+$('#opacity').value; const renderer=L.canvas({padding:0.5});
  let lines=0, singles=0;
  routes.forEach(arr=>{
    if(arr.length<2){ singles++; return; }
    lines++;
    L.polyline(arr, { color:'#ff3b30', weight:2, opacity, pane:'routes', renderer }).addTo(groupLines);
  });
  if(lines===0 && routes.size>0){ setStatus(`⚠️ 没有可绘制的线：检测到 ${routes.size} 条路线，但 ${singles} 条只有 1 个点。检查 route id 列。`); }
}
function populateRouteSelect(){
  const sel=$('#routeSelect'); sel.innerHTML='<option value="">—</option>';
  [...routes.entries()].sort((a,b)=>b[1].length-a[1].length).slice(0,500).forEach(([k])=>{
    const opt=document.createElement('option'); opt.value=k; opt.textContent=k; sel.appendChild(opt);
  });
}
function getTopRouteId(){ let best=null,bestLen=0; routes.forEach((pts,id)=>{ if(pts.length>bestLen){best=id; bestLen=pts.length;} }); return best; }
function fitToPoints(pts){ if(!pts.length) return; const b=L.latLngBounds(pts.map(p=>L.latLng(p[0],p[1]))); map.fitBounds(b.pad(0.1)); }

/* ===== Animation (snake reveal, color picker, default speed=20) ===== */
$('#play').addEventListener('click', ()=>{
  const id = $('#routeSelect').value || getTopRouteId();
  if(!id){ if(routes.size===0) setStatus('❌ 还没加载数据。先 Upload CSV。'); else setStatus('请选择要回放的 route id。'); return; }
  const path = routes.get(id) || [];
  if(path.length<2){ setStatus('该路线点数不足（<2）。请换一个 id。'); return; }
  const color = $('#markerColor').value || '#ff7b72';
  playRoute(path, +$('#speed').value || 20, id, color);
});

function playRoute(path, speedPtsPerSec, idLabel, color){
  stopAnim();

  const snake = L.polyline([], { color, weight:6, opacity:0.95, pane:'anim' }).addTo(map);
  const marker = L.circleMarker(path[0], {
    radius:7, color:'#fff', fillColor:color, fillOpacity:1, opacity:1, pane:'anim'
  }).addTo(map);
  marker.getElement()?.style && (marker.getElement().style.filter = 'drop-shadow(0 0 6px rgba(255,255,255,.9))');

  map.fitBounds(L.latLngBounds(path), { padding:[40,40] });

  let i=1, n=path.length;
  const interval = 1000/Math.max(1, speedPtsPerSec);
  setStatus(`▶ 正在播放：${idLabel}  (${i}/${n})`);
  const timer = setInterval(()=>{
    snake.setLatLngs(path.slice(0, i+1));
    marker.setLatLng(path[i]);
    i++;
    setStatus(`▶ 正在播放：${idLabel}  (${Math.min(i,n)}/${n})`);
    if(i>=n){
      clearInterval(timer);
      setTimeout(()=>{ map.removeLayer(snake); }, 600);
      setStatus(`✓ 完成：${idLabel}  (${n} pts)`);
    }
  }, interval);

  anim = { timer, marker, snake };
}
function stopAnim(){
  if(anim){
    clearInterval(anim.timer);
    map.removeLayer(anim.marker);
    map.removeLayer(anim.snake);
    anim=null;
  }
}
map.on('zoomstart', stopAnim);

/* ===== Callouts: parse -> preview on map -> export transparent PNG ===== */
function parseCalloutsText(){
  const txt = ($('#callouts')?.value || '').trim();
  if(!txt) return [];
  return txt.split(/\n+/).map((line, i)=>{
    const [lon, lat, ...rest] = line.split(/\s*,\s*/);
    const label = rest.join(',').trim();
    return {
      i: i+1,
      lon: +lon, lat: +lat,
      label: label || `Hotspot ${i+1}`
    };
  }).filter(d => Number.isFinite(d.lon) && Number.isFinite(d.lat));
}
function renderCallouts(){
  groupCallouts.clearLayers();
  const arr = parseCalloutsText();
  arr.forEach(d=>{
    const icon = L.divIcon({ className:'', html:`<div class="callout-badge">${d.i}</div>`, iconSize:[26,26], iconAnchor:[13,13] });
    L.marker([d.lat, d.lon], { icon, pane:'callouts' }).addTo(groupCallouts);

    const tip = L.tooltip({
      permanent:true, direction:'right', offset:[14,-14],
      className:'callout', pane:'callouts'
    }).setContent(`${d.i}. ${d.label}`);
    L.marker([d.lat, d.lon], { opacity:0, pane:'callouts' }).bindTooltip(tip).addTo(groupCallouts);
  });
  setStatus(`✓ Callouts previewed (${arr.length}).`);
}
function exportOverlayPNG(){
  const arr = parseCalloutsText();
  if(arr.length===0){ setStatus('先在 Callouts 文本框里填入 lon,lat,label。'); return; }

  const size = map.getSize();
  const W0 = size.x, H0 = size.y;
  const targetW = 4000;
  const s = targetW / W0;
  const targetH = Math.round(H0 * s);

  const cvs = document.createElement('canvas');
  cvs.width = targetW; cvs.height = targetH;
  const g = cvs.getContext('2d');
  g.clearRect(0,0,targetW,targetH); // 透明

  arr.forEach(d=>{
    const p = map.latLngToContainerPoint([d.lat, d.lon]);
    const x = Math.round(p.x * s), y = Math.round(p.y * s);

    const R  = Math.max(12, Math.round(18*s));
    const LW = Math.max(2,  Math.round(4*s));
    const fz = Math.max(12, Math.round(22*s));

    g.save();
    g.beginPath(); g.arc(x, y, R, 0, Math.PI*2);
    g.fillStyle = '#111'; g.fill();
    g.lineWidth = LW; g.strokeStyle = '#ffffff'; g.stroke();
    g.fillStyle = '#ffffff'; g.font = `700 ${fz}px system-ui,ui-sans-serif`;
    g.textAlign='center'; g.textBaseline='middle';
    g.fillText(String(d.i), x, y);
    g.restore();

    const ox = Math.round(28*s), oy = Math.round(-28*s);
    const lx = x + ox, ly = y + oy;

    g.save();
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = Math.max(1, Math.round(2*s));
    g.beginPath();
    g.moveTo(x + Math.round(R*0.7), y - Math.round(R*0.2));
    g.lineTo(lx - Math.round(6*s), ly - Math.round(6*s));
    g.stroke();

    const text = `${d.i}. ${d.label}`;
    const padX = Math.round(10*s), padY = Math.round(8*s);
    g.font = `${Math.max(12, Math.round(20*s))}px system-ui,ui-sans-serif`;
    const tw = Math.ceil(g.measureText(text).width);
    const th = Math.round(28*s);
    const rx = lx, ry = ly - th, rw = tw + padX*2, rh = th + padY*2;

    const r = Math.round(8*s);
    g.fillStyle = 'rgba(255,255,255,0.96)';
    g.strokeStyle = '#d8dbe7'; g.lineWidth = Math.max(1, Math.round(2*s));
    roundRect(g, rx, ry, rw, rh, r); g.fill(); g.stroke();

    g.fillStyle = '#111';
    g.fillText(text, rx + padX, ry + padY + Math.round(20*s));
    g.restore();
  });

  cvs.toBlob(b=>{
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = 'callouts_overlay_4000w.png';
    a.click(); URL.revokeObjectURL(a.href);
    setStatus(`✓ 已导出覆盖层（透明 PNG，${targetW}×${targetH}）`);
  }, 'image/png');
}
function roundRect(ctx, x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.lineTo(x+w-r, y);
  ctx.quadraticCurveTo(x+w, y, x+w, y+r);
  ctx.lineTo(x+w, y+h-r);
  ctx.quadraticCurveTo(x+w, y+h, x+w-r, y+h);
  ctx.lineTo(x+r, y+h);
  ctx.quadraticCurveTo(x, y+h, x, y+h-r);
  ctx.lineTo(x, y+r);
  ctx.quadraticCurveTo(x, y, x+r, y);
  ctx.closePath();
}

/* ===== Export PNG (4k) — base + all overlay panes ===== */
$('#exportPNG').addEventListener('click', ()=>{
  setStatus('⏳ Export PNG…');
  window.leafletImage(map, function(err, baseCanvas){
    if(err){ setStatus('导出失败：'+err.message); return; }

    const targetW = 4000;
    const scale   = targetW / baseCanvas.width;
    const targetH = Math.round(baseCanvas.height * scale);

    const out = document.createElement('canvas');
    out.width = targetW; out.height = targetH;
    const g = out.getContext('2d');
    g.imageSmoothingEnabled = true;

    // 1) 底图
    g.drawImage(baseCanvas, 0, 0, targetW, targetH);

    // 2) 覆盖层：routes/dots/anim/callouts（含热力）
    ['routes','dots','anim','callouts'].forEach(paneName=>{
      const paneEl = map.getPane(paneName);
      if(!paneEl) return;
      Array.from(paneEl.querySelectorAll('canvas')).forEach(cv=>{
        if(!cv || !cv.width || !cv.height) return;
        g.drawImage(cv, 0, 0, targetW, targetH);
      });
      // callouts 预览是 div/tooltip，不在 canvas；单独再画一遍透明 PNG 更稳，这里保持底图+线条导出
    });

    out.toBlob(b=>{
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = 'map_export_4k.png';
      a.click(); URL.revokeObjectURL(a.href);
      setStatus('✓ 已导出 PNG (4k，含覆盖层)');
    }, 'image/png');
  });
});

/* ===== Export GIF — fetch worker -> blob url (works under file://) ===== */
$('#exportGIF').addEventListener('click', async ()=>{
  const id = $('#routeSelect').value || getTopRouteId();
  if(!id){ setStatus('先选择一条路线再导出 GIF。'); return; }
  const path = routes.get(id) || []; if(path.length<2){ setStatus('该路线太短。'); return; }

  try{
    const color = $('#markerColor').value || '#ff7b72';
    const speed = +($('#speed').value||20);
    const fps   = 20;
    const W0 = map.getSize().x, H0 = map.getSize().y;
    const outW = Math.max(640, +($('#gifW').value||1280));
    const outH = Math.round(outW * H0 / W0);

    setStatus('⏳ Export GIF… 缓存底图');
    const baseCanvas = await new Promise((res,rej)=> window.leafletImage(map, (err, c)=> err?rej(err):res(c)));
    const baseImg = new Image(); baseImg.src = baseCanvas.toDataURL('image/png'); await new Promise(r=> baseImg.onload=r);

    const px = path.map(ll => map.latLngToContainerPoint(L.latLng(ll[0], ll[1])));
    const durationSec = path.length / Math.max(1, speed);
    const frameCount  = Math.max(10, Math.ceil(durationSec * fps));
    const step        = Math.max(1, Math.ceil(px.length / frameCount));

    const off = document.createElement('canvas'); off.width = outW; off.height = outH;
    const ictx = off.getContext('2d'); ictx.imageSmoothingEnabled = true;

    const workerBlobURL = await (async ()=>{
      const resp = await fetch('https://unpkg.com/gif.js.optimized/dist/gif.worker.js');
      const code = await resp.text();
      return URL.createObjectURL(new Blob([code], {type:'application/javascript'}));
    })();

    const gif = new GIF({
      workers: 2, quality: 10, workerScript: workerBlobURL,
      width: outW, height: outH, background: '#ffffff'
    });

    setStatus('⏳ 生成 GIF 帧…');
    for(let i = 1; i <= px.length; i += step){
      ictx.clearRect(0,0,outW,outH);
      ictx.drawImage(baseImg, 0, 0, outW, outH);

      ictx.save();
      ictx.strokeStyle = color;
      ictx.lineWidth = Math.max(2, Math.round(6 * outW / W0));
      ictx.lineJoin = 'round'; ictx.lineCap = 'round';
      ictx.beginPath();
      for(let k=0;k<Math.min(i,px.length);k++){
        const x = px[k].x * (outW/W0), y = px[k].y * (outH/H0);
        if(k===0) ictx.moveTo(x,y); else ictx.lineTo(x,y);
      }
      ictx.stroke();

      const last = px[Math.min(i,px.length)-1];
      const mx = last.x * (outW/W0), my = last.y * (outH/H0);
      ictx.fillStyle = color; ictx.strokeStyle = '#fff';
      ictx.lineWidth = Math.max(2, Math.round(2 * outW / W0));
      ictx.beginPath(); ictx.arc(mx, my, Math.max(5, Math.round(7 * outW / W0)), 0, Math.PI*2); ictx.fill(); ictx.stroke();
      ictx.restore();

      gif.addFrame(off, {copy:true, delay: Math.round(1000/fps)});
    }

    gif.on('finished', function(blob){
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `route_${id}_anim.gif`;
      a.click(); URL.revokeObjectURL(a.href);
      URL.revokeObjectURL(workerBlobURL);
      setStatus('✓ 已导出 GIF');
    });
    gif.render();
  }catch(err){
    console.error(err);
    setStatus('❌ GIF 导出失败：'+err.message+'。可尝试降低 GIF 宽度或先关闭热力层。');
  }
});
