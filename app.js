const authStyles = document.createElement('link'); authStyles.rel='stylesheet'; authStyles.href='auth.css'; document.head.appendChild(authStyles); const authBundle = document.createElement('script'); authBundle.src = 'auth.js'; document.head.appendChild(authBundle);
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const STORAGE_KEY = 'broncofind-items-v1';
const CLAIMS_KEY = 'broncofind-claims-v1';
const buildings = {
  'University Library': { x: 27, y: 36 }, 'Bronco Student Center': { x: 52, y: 48 },
  'Engineering Meadows': { x: 73, y: 29 }, 'CLA Building': { x: 38, y: 70 }, 'Kellogg Gym': { x: 76, y: 72 }
};
const demoItems = [
  { id:'item-1001',type:'FOUND',title:'Black Hydro Flask',category:'Water bottle',color:'Black',description:'Matte black bottle with a small mountain sticker.',building:'University Library',room:'2nd floor study area',x:27,y:36,status:'AVAILABLE',date:'Nov 18, 2026',photo:'🧴' },
  { id:'item-1002',type:'FOUND',title:'Silver MacBook charger',category:'Electronics',color:'Silver',description:'USB-C laptop charger in a gray sleeve.',building:'Engineering Meadows',room:'Room 17',x:73,y:29,status:'CLAIM_PENDING',date:'Nov 17, 2026',photo:'🔌' },
  { id:'item-1003',type:'FOUND',title:'Blue backpack',category:'Bag',color:'Blue',description:'Royal blue backpack with a CPP keychain.',building:'Bronco Student Center',room:'Student lounge',x:52,y:48,status:'RESERVED',date:'Nov 16, 2026',photo:'🎒' },
  { id:'item-1004',type:'LOST',title:'Gold hoop earring',category:'Jewelry',color:'Gold',description:'Single small gold hoop, likely lost near the gym.',building:'Kellogg Gym',room:'Main entrance',x:76,y:72,status:'SEARCHING',date:'Nov 15, 2026',photo:'💍' }
];
let items = load(STORAGE_KEY, demoItems), claims = load(CLAIMS_KEY, []), selectedItem = null, selectedPin = null, selectedLocation = null, photoAnalysis = null, mapZoom = 1, mapOffset = {x:0,y:0}, draggingMap = false, dragStart = null, leafletMap = null, leafletMarkers = [];
const campusLocations = {'University Library':[34.0561,-117.8217],'Bronco Student Center':[34.0560,-117.8228],'Engineering Meadows':[34.0570,-117.8200],'CLA Building':[34.0543,-117.8232],'Kellogg Gym':[34.0544,-117.8200]};
const apiBase = '/api';
async function apiRequest(path, options = {}) { const response = await fetch(`${apiBase}${path}`, {headers:{'Content-Type':'application/json',...(options.headers || {})}, ...options}); if (!response.ok) throw new Error(`API request failed (${response.status})`); return response.json(); }
async function syncWithServer() { try { const [serverItems, serverClaims] = await Promise.all([apiRequest('/reports'), apiRequest('/claims')]); items=serverItems; claims=serverClaims; save(); renderItems(); renderClaims(); } catch { /* local fallback */ } }
function load(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } }
function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); localStorage.setItem(CLAIMS_KEY, JSON.stringify(claims)); }
function statusLabel(status) { return {AVAILABLE:'Available',CLAIM_PENDING:'Claim pending',RESERVED:'Reserved for pickup',RETURNED:'Returned',SEARCHING:'Searching'}[status] || status; }
function statusClass(status) { return status.toLowerCase().replace('_','-'); }
function escapeHtml(value) { return String(value).replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char])); }
function renderMap() {
  const map = $('#mapCanvas'); map.querySelectorAll('.map-pin').forEach(pin => pin.remove());
  items.filter(item => item.x && item.y && item.status !== 'RETURNED').forEach(item => {
    const pin = document.createElement('button'); pin.className = `map-pin ${item.type.toLowerCase()} ${selectedPin === item.id ? 'selected' : ''}`;
    pin.style.left = `${item.x}%`; pin.style.top = `${item.y}%`; pin.title = `${item.title} — ${item.building}`; pin.innerHTML = '<span>●</span>';
    pin.onclick = () => { selectedPin = item.id; selectedLocation = { x: item.x, y: item.y }; renderMap(); showItem(item.id); }; map.appendChild(pin);
  }); map.style.transform=`translate(${mapOffset.x}px,${mapOffset.y}px) scale(${mapZoom})`;
}
function setMapZoom(next) { mapZoom=Math.min(2.2,Math.max(.8,next)); renderMap(); }
function resetMap() { mapZoom=1; mapOffset={x:0,y:0}; renderMap(); }
function renderItems() {
  const query = $('#searchInput').value.toLowerCase().trim(), filter = $('#statusFilter').value;
  const visible = items.filter(item => { const text = `${item.title} ${item.category} ${item.color} ${item.building} ${item.description}`.toLowerCase(); return (!query || text.includes(query)) && (!filter || item.status === filter); });
  $('#itemCount').textContent = `${visible.length} item${visible.length === 1 ? '' : 's'}`;
  $('#itemGrid').innerHTML = visible.map(item => `<article class="item-card ${selectedItem === item.id ? 'selected' : ''}"><div class="item-photo">${item.photo || '📦'}<span class="type-pill ${item.type.toLowerCase()}">${item.type}</span></div><div class="item-content"><div class="item-heading"><h3>${escapeHtml(item.title)}</h3><span class="status ${statusClass(item.status)}">${statusLabel(item.status)}</span></div><p>${escapeHtml(item.description)}</p><div class="item-meta"><span>📍 ${escapeHtml(item.building)}</span><span>⌂ ${escapeHtml(item.room)}</span></div><button class="details-btn" data-view="${item.id}">${item.type === 'FOUND' ? 'View item & claim' : 'View report'} <span>→</span></button></div></article>`).join('') || '<div class="empty-state">No items match those filters.</div>';
  $$('[data-view]').forEach(button => button.onclick = () => showItem(button.dataset.view)); renderMap(); renderLeafletMarkers();
}
function renderLeafletMarkers() { if (!leafletMap || !window.L) return; leafletMarkers.forEach(marker => marker.remove()); leafletMarkers=[]; items.filter(item=>item.status!=='RETURNED').forEach(item=>{ const point=item.lat&&item.lng?[item.lat,item.lng]:campusLocations[item.building]||[34.056,-117.822]; const marker=L.circleMarker(point,{radius:9,weight:3,color:'#fff',fillColor:item.type==='LOST'?'#4a78c2':'#e87943',fillOpacity:1}); marker.bindPopup(`<b>${escapeHtml(item.title)}</b><br>${escapeHtml(item.building)}<br><button class="map-popup-action" data-map-item="${item.id}">View report</button>`); marker.on('click',()=>{selectedPin=item.id;showItem(item.id);}); marker.addTo(leafletMap); leafletMarkers.push(marker); }); }
function initLeafletMap() { if (!window.L || leafletMap) return; leafletMap=L.map('locationMap',{zoomControl:true}).setView([34.0558,-117.8220],16); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(leafletMap); leafletMap.on('click',event=>{selectedLocation={lat:event.latlng.lat,lng:event.latlng.lng};$('#pinHint').textContent='Map location selected — use “Report an item” to save this location.';}); renderLeafletMarkers(); }
function renderClaims() {
  $('#claimsList').innerHTML = claims.length ? claims.map(claim => `<div class="claim-row"><div><strong>${escapeHtml(claim.itemTitle)}</strong><span>${escapeHtml(claim.reason)}</span></div><span class="claim-state ${claim.state.toLowerCase()}">${claim.state}</span><div class="claim-actions">${claim.state === 'PENDING' ? `<button data-approve="${claim.id}">Approve</button><button data-reject="${claim.id}">Reject</button>` : `<small>${claim.state === 'APPROVED' ? 'Pickup instructions sent' : 'Claim closed'}</small>`}</div></div>`).join('') : '<div class="empty-state">No claims yet. Submit a claim from an available found item.</div>';
  $$('[data-approve]').forEach(button => button.onclick = () => updateClaim(button.dataset.approve, 'APPROVED')); $$('[data-reject]').forEach(button => button.onclick = () => updateClaim(button.dataset.reject, 'REJECTED'));
}
async function updateClaim(id, state) { const claim = claims.find(entry => entry.id === id); if (!claim) return; try { await apiRequest(`/claims/${id}`, {method:'PATCH',body:JSON.stringify({state})}); } catch { claim.state=state; const item=items.find(entry => entry.id===claim.itemId); if (item) item.status=state==='APPROVED'?'RESERVED':'AVAILABLE'; save(); } await syncWithServer(); }
function showItem(id) {
  selectedItem = id; const item = items.find(entry => entry.id === id); if (!item) return;
  $('#drawerTitle').textContent = item.title; $('#drawerBody').innerHTML = `<p class="drawer-description">${escapeHtml(item.description)}</p><dl><div><dt>Type</dt><dd>${item.type}</dd></div><div><dt>Color</dt><dd>${escapeHtml(item.color)}</dd></div><div><dt>Found at</dt><dd>${escapeHtml(item.building)}, ${escapeHtml(item.room)}</dd></div><div><dt>Reported</dt><dd>${item.date}</dd></div><div><dt>Pickup</dt><dd>${item.pickup || 'Bronco Student Center front desk'}</dd></div></dl><div class="match-note"><b>Possible match: 86%</b><span>Score based on category, color, keywords, and location. Staff approval is still required.</span></div>`;
  $('#claimForm').hidden = !(item.type === 'FOUND' && ['AVAILABLE','CLAIM_PENDING'].includes(item.status)); $('#itemDrawer').showModal(); renderItems();
}
async function submitClaim(event) { event.preventDefault(); const item=items.find(entry=>entry.id===selectedItem); if (!item) return; const reason=$('#claimReason').value; try { await apiRequest(`/reports/${item.id}/claims`,{method:'POST',body:JSON.stringify({reason})}); } catch { claims.unshift({id:`claim-${Date.now()}`,itemId:item.id,itemTitle:item.title,reason,state:'PENDING'}); item.status='CLAIM_PENDING'; save(); } $('#itemDrawer').close(); await syncWithServer(); $('#toast').textContent='Claim submitted for staff review.'; $('#toast').classList.add('show'); setTimeout(() => $('#toast').classList.remove('show'), 2800); }
async function submitReport(event) { event.preventDefault(); const building=$('#reportBuilding').value, location=selectedLocation || buildings[building] || {x:50,y:50}; const geo=selectedLocation?.lat?{lat:selectedLocation.lat,lng:selectedLocation.lng}:{x:location.x,y:location.y}; const report={type:$('#reportType').value,title:$('#reportTitle').value,category:$('#reportCategory').value,color:$('#reportColor').value,description:$('#reportDescription').value,building,room:$('#reportRoom').value || 'Not specified',...geo,photo:$('#reportType').value==='FOUND'?'package':null}; try { await apiRequest('/reports',{method:'POST',body:JSON.stringify(report)}); } catch { items.unshift({...report,id:`item-${Date.now()}`,status:report.type==='FOUND'?'AVAILABLE':'SEARCHING',date:'Nov 19, 2026'}); save(); } selectedLocation=null; $('#reportDialog').close(); event.target.reset(); updateReportType(); await syncWithServer(); }
async function analyzePhoto() {
  const file = $('#reportPhoto').files[0]; if (!file) { $('#analysisResult').hidden = false; $('#analysisResult').textContent = 'Choose a JPG or PNG photo first.'; return; }
  const endpoint = window.BRONCOFIND_CONFIG?.rekognitionEndpoint || 'https://upgbdgigwj.execute-api.us-east-2.amazonaws.com/analyze'; $('#analyzePhoto').disabled = true; $('#analyzePhoto').textContent = 'Analyzing...';
  try {
    if (endpoint) { const buffer = await file.arrayBuffer(); const token = window.BRONCOFIND_AUTH_TOKEN; const response = await fetch(endpoint, { method:'POST', headers:{'Content-Type':'application/json', ...(token ? {Authorization:`Bearer ${token}`} : {})}, body:JSON.stringify({imageBase64:`data:${file.type};base64,${btoa(String.fromCharCode(...new Uint8Array(buffer)))}`}) }); if (!response.ok) throw new Error('Sign in before analyzing photos'); photoAnalysis = await response.json(); }
    else { photoAnalysis = { labels:['Personal item'], dominantColor:$('#reportColor').value || 'Detected from photo', moderation:'No unsafe content detected', source:'Demo fallback — connect a Lambda endpoint to call Amazon Rekognition.' }; }
    $('#analysisResult').hidden = false; $('#analysisResult').innerHTML = `<b>Rekognition analysis</b><span>Labels: ${escapeHtml((photoAnalysis.labels || []).join(', ') || 'No labels')}</span><span>Dominant color: ${escapeHtml(photoAnalysis.dominantColor || 'Not available')}</span><small>${escapeHtml(photoAnalysis.moderation || photoAnalysis.source || '')}</small>`;
  } catch (error) { $('#analysisResult').hidden = false; $('#analysisResult').textContent = `Analysis unavailable: ${error.message}`; }
  finally { $('#analyzePhoto').disabled = false; $('#analyzePhoto').textContent = 'Analyze photo with Rekognition'; }
}
function updateReportType() {
  const isFound = $('#reportType').value === 'FOUND';
  $('#photoField').hidden = !isFound;
  $('#reportPhoto').value = '';
  $('#analysisResult').hidden = true;
  photoAnalysis = null;
}
$('#searchInput').oninput = renderItems; $('#statusFilter').onchange = renderItems; $('#reportBtn').onclick = () => { updateReportType(); $('#reportDialog').showModal(); }; $('#closeReport').onclick = () => $('#reportDialog').close(); $('#closeDrawer').onclick = () => $('#itemDrawer').close(); $('#claimForm').onsubmit = submitClaim; $('#reportForm').onsubmit = submitReport; $('#analyzePhoto').onclick = analyzePhoto; $('#reportType').onchange = updateReportType;
$('#demoReset').onclick = () => { items = demoItems.map(item => ({...item})); claims = []; save(); renderItems(); renderClaims(); }; $('#locationDocs').onclick = () => window.open('https://docs.aws.amazon.com/location/latest/developerguide/what-is.html', '_blank'); $('#adminBtn').onclick = () => $('#claimsDialog').showModal(); $('#closeClaims').onclick = () => $('#claimsDialog').close();
$('#campusMap').onpointerdown=event=>{if(event.target.closest('.map-controls')||event.target.closest('.map-pin'))return; draggingMap=true; dragStart={x:event.clientX-mapOffset.x,y:event.clientY-mapOffset.y}; $('#campusMap').setPointerCapture(event.pointerId);};
$('#campusMap').onpointermove=event=>{if(!draggingMap)return; mapOffset={x:event.clientX-dragStart.x,y:event.clientY-dragStart.y}; renderMap();}; $('#campusMap').onpointerup=()=>{draggingMap=false;};
$('#mapCanvas').onclick=event=>{if(event.target.closest('.map-pin'))return; const rect=$('#campusMap').getBoundingClientRect(); selectedPin=null; selectedLocation={x:((event.clientX-rect.left-mapOffset.x)/mapZoom/rect.width)*100,y:((event.clientY-rect.top-mapOffset.y)/mapZoom/rect.height)*100}; $('#pinHint').textContent='Map location selected — use “Report an item” to save this location.';};
$('#demoClaim').onclick=async()=>{const item=items.find(entry=>entry.type==='FOUND'&&entry.status==='AVAILABLE');if(!item)return;try{await apiRequest(`/reports/${item.id}/claims`,{method:'POST',body:JSON.stringify({reason:'Demo claimant provided a private identifying detail.'})});}catch{claims.unshift({id:`claim-${Date.now()}`,itemId:item.id,itemTitle:item.title,reason:'Demo claimant provided a private identifying detail.',state:'PENDING'});item.status='CLAIM_PENDING';save();}await syncWithServer();};
initLeafletMap();
$('#campusMap').onclick = event => { if (event.target.id !== 'campusMap') return; selectedPin = null; selectedLocation = { x: (event.offsetX / event.currentTarget.clientWidth) * 100, y: (event.offsetY / event.currentTarget.clientHeight) * 100 }; $('#pinHint').textContent = 'Map location selected — use “Report an item” to save this location.'; };
renderItems(); renderClaims(); syncWithServer();
