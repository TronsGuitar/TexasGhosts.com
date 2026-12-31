'use strict';
const $ = id => document.getElementById(id);
const el = (tag, text) => Object.assign(document.createElement(tag), {textContent:text});
const map = L.map('map',{maxZoom:19,zoomSnap:0.25,zoomAnimation:false});
const texas = [[25.8,-106.65],[36.5,-93.5]];
map.fitBounds(texas,{padding:[24,24]});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
  attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>', maxZoom:19
}).addTo(map);
const pins = L.layerGroup().addTo(map);
const area = L.layerGroup().addTo(map);
const categories = ['Historical markers','Historic houses','Cemeteries','Ghost towns','Folklore','Community'];
const colors = ['#ffc56c','#66d7c3','#a89bff','#ff9474','#ff99c8','#90cfff'];
const checks = categories.map((name,i)=>{
  const label = el('label','');
  const box = document.createElement('input');
  box.type='checkbox';
  box.checked=true;
  box.onchange=()=>filter(true);
  label.style.setProperty('--c',colors[i]);
  label.append(box,name);
  $('filters').append(label);
  return box;
});
let records=[], matches=[], origin=null, request=0, ready=false;
const miles = 1609.344;
const number = n => n.toLocaleString('en-US');
const subtitle = r => [r.type, r.county && r.county+' County',
  origin && (r.house?'≈ ':'')+r.distance.toFixed(1)+' mi'].filter(Boolean).join(' · ');

function detail(r){
  const content=el('div','');
  content.append(el('strong',r.name),el('p',subtitle(r)));
  if(r.story) content.append(el('p',r.story));
  if(r.house) content.append(el('p','Approximate area. Respect private property.'));
  if(r.category===2) content.append(el('p','Approximate location. Verify public access.'));
  if(r.atlas){
    const link=el('a','View Texas Historic Sites Atlas ↗');
    link.href='https://atlas.thc.texas.gov/Details/'+r.atlas;
    link.target='_blank';
    link.rel='noopener';
    content.append(link);
  }
  L.popup({maxWidth:255}).setLatLng(r.pos).setContent(content).openOn(map);
}
function focusRecord(r){
  map.setView(r.pos,r.house?12:16,{animate:false});
  detail(r);
}

// Group only visible points into screen cells. Never create 30,000 DOM nodes.
function draw(){
  pins.clearLayers();
  const cells=new Map(), bounds=map.getBounds(), gap=60;
  for(const r of matches){
    if(!bounds.contains(r.pos)) continue;
    const p=map.latLngToLayerPoint(r.pos);
    const x=Math.floor(p.x/gap), y=Math.floor(p.y/gap);
    let cell;
    for(let i=x-1;i<=x+1 && !cell;i++){
      for(let j=y-1;j<=y+1;j++){
        const neighbor=cells.get(i+','+j);
        if(neighbor && Math.abs(neighbor.p.x-p.x)<gap && Math.abs(neighbor.p.y-p.y)<gap){
          cell=neighbor;
          break;
        }
      }
    }
    if(!cell){
      cell={p,group:[]};
      cells.set(x+','+y,cell);
    }
    cell.group.push(r);
  }
  for(const {group} of cells.values()){
    const r=group[0], many=group.length>1;
    const pos=r.pos;
    const size=many?40:16;
    const icon=L.divIcon({className:many?'cluster':'point',iconSize:[size,size],
      html:many?number(group.length):''});
    const marker=L.marker(pos,{icon,title:many?number(group.length)+' records':r.name}).addTo(pins);
    marker.getElement().style.setProperty('--c',colors[r.category]);
    marker.on('click',()=>{
      if(!many) return detail(r);
      if(map.getZoom()<19 && group.some(x=>!x.pos.equals(r.pos))){
        map.fitBounds(group.map(x=>x.pos),{padding:[24,24],animate:false});
        return;
      }
      const menu=el('div','');
      group.forEach(x=>{
        const link=el('button',x.name+' · '+x.type);
        link.onclick=()=>detail(x);
        menu.append(link);
      });
      L.popup().setLatLng(pos).setContent(menu).openOn(map);
    });
  }
}
function list(start=0){
  if(!start){ $('results').replaceChildren(); $('results').scrollTop=0; }
  for(const r of matches.slice(start,start+50)){
    const button=el('button',r.name);
    const dot=el('i','');
    dot.style.setProperty('--c',colors[r.category]);
    button.prepend(dot);
    button.append(el('small',subtitle(r)));
    button.onclick=()=>focusRecord(r);
    $('results').append(button);
  }
  if(matches.length>start+50){
    const more=el('button','Show more');
    more.onclick=()=>{more.remove();list(start+50)};
    $('results').append(more);
  }
}
function filter(fit=false){
  if(!ready) return;
  map.closePopup();
  const query=$('q').value.trim().toLowerCase();
  const radius=Number($('radius').value);
  matches=records.filter(r=> (checks[r.category].checked || (r.dual && checks[0].checked))
    && r.search.includes(query) && (!origin || r.distance<=radius));
  if(origin) matches.sort((a,b)=>a.distance-b.distance);
  $('count').textContent=matches.length?number(matches.length)+' records'+(origin?' within '+radius+' mi':''):'No matches. Try a wider search.';
  list();
  area.clearLayers();
  if(origin){
    const ring=L.circle(origin,{radius:radius*miles,color:'#68d1c7',weight:2,fillOpacity:.08}).addTo(area);
    L.circleMarker(origin,{radius:6,color:'white',fillColor:'#20aaa0',fillOpacity:1}).addTo(area);
    if(fit) map.fitBounds(ring.getBounds(),{animate:false});
  }else if(fit){
    map.fitBounds(query && matches.length?matches.map(r=>r.pos):texas,{maxZoom:12,padding:[24,24],animate:false});
  }
  draw();
}
function nearby(pos,message){
  request++;
  origin=pos;
  $('notice').textContent=message;
  for(const r of records) r.distance=pos.distanceTo(r.pos)/miles;
  filter(true);
}
$('near').onclick=()=>{
  const id=++request;
  const fail=()=>{if(id===request) $('notice').textContent='Location unavailable. Pan the map and search from its center.'};
  if(!navigator.geolocation) return fail();
  $('notice').textContent='Waiting for location permission…';
  navigator.geolocation.getCurrentPosition(({coords})=>{
    if(id===request) nearby(L.latLng(coords.latitude,coords.longitude),'Distances from your location. House locations are approximate.');
  },fail,{timeout:12000,maximumAge:0});
};
$('center').onclick=()=>nearby(map.getCenter(),'Distances from the selected map center.');
$('reset').onclick=()=>{
  request++;
  origin=null;
  $('q').value='';
  $('radius').value='10';
  checks.forEach(box=>box.checked=true);
  if(ready) $('notice').textContent='';
  filter(true);
};
$('radius').onchange=()=>filter(true);
$('q').oninput=()=>filter(true);
$('about').onclick=()=>document.querySelector('dialog').showModal();
$('close').onclick=()=>document.querySelector('dialog').close();
map.on('moveend',draw);
new ResizeObserver(()=>map.invalidateSize()).observe($('map'));

async function load(path){
  const response=await fetch('data/'+path);
  if(!response.ok) throw Error(path);
  return response.json();
}
async function init(){
  const manifest=await load('thc_markers.json');
  const chunks=await Promise.all(manifest.files.map(file=>load('history/'+file)));
  const rows=chunks.flat();
  if(rows.length!==manifest.counts.reduce((a,b)=>a+b)) throw Error('Incomplete history data');
  for(const [kind,atlas,name,lat,lng,county] of rows){
    const category=kind===3?1:kind;
    const type=['Historical marker','National Register house','Cemetery','House marker'][kind];
    records.push({category,atlas,name,county,pos:L.latLng(lat,lng),type,dual:kind===3,house:category===1});
  }
  const add=(category,name,lat,lng,story)=>records.push({category,name,pos:L.latLng(lat,lng),story,type:categories[category]});
  add(2,'Riley Pioneer Cemetery (Carrollton)',32.9756,-96.8900,'Local entry · 1880s pioneer family burial plot.');
  add(3,'Terlingua Ghost Town',29.3208,-103.615,'Former mercury mining camp.');
  add(4,'Donkey Lady Bridge (San Antonio)',29.297,-98.44,'Texas urban legend.');
  const community=await load('community_ghosts.json');
  for(const p of community) if(Number.isFinite(p.lat)&&Number.isFinite(p.lng??p.lon)) add(5,String(p.title),p.lat,p.lng??p.lon,p.story);
  records.forEach(r=>r.search=(r.name+' '+(r.county?r.county+' County':'')).toLowerCase());
  records.sort((a,b)=>a.name.localeCompare(b.name));
  ready=true;
  $('near').disabled=$('center').disabled=false;
  $('notice').textContent='';
  filter(true);
}
init().catch(error=>{
  console.error(error);
  $('notice').textContent='History data failed to load. Please reload the page.';
});
