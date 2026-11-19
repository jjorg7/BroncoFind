import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const dataFile = join(root, 'data.json');
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json' };
const demo = [
  { id:'item-1001', type:'FOUND', title:'Black Hydro Flask', category:'Water bottle', color:'Black', description:'Matte black bottle with a small mountain sticker.', building:'University Library', room:'2nd floor study area', x:27, y:36, status:'AVAILABLE', date:'Nov 18, 2026', photo:'bottle' },
  { id:'item-1002', type:'FOUND', title:'Silver MacBook charger', category:'Electronics', color:'Silver', description:'USB-C laptop charger in a gray sleeve.', building:'Engineering Meadows', room:'Room 17', x:73, y:29, status:'CLAIM_PENDING', date:'Nov 17, 2026', photo:'charger' },
  { id:'item-1003', type:'FOUND', title:'Blue backpack', category:'Bag', color:'Blue', description:'Royal blue backpack with a CPP keychain.', building:'Bronco Student Center', room:'Student lounge', x:52, y:48, status:'RESERVED', date:'Nov 16, 2026', photo:'backpack' },
  { id:'item-1004', type:'LOST', title:'Gold hoop earring', category:'Jewelry', color:'Gold', description:'Single small gold hoop, likely lost near the gym.', building:'Kellogg Gym', room:'Main entrance', x:76, y:72, status:'SEARCHING', date:'Nov 15, 2026', photo:null }
];
let state = existsSync(dataFile) ? JSON.parse(readFileSync(dataFile, 'utf8')) : { items: demo, claims: [] };
function persist() { writeFileSync(dataFile, JSON.stringify(state, null, 2)); }
function send(res, status, value) { res.writeHead(status, {'Content-Type':'application/json','Access-Control-Allow-Origin':'*'}); res.end(JSON.stringify(value)); }
function body(req) { return new Promise((resolve, reject) => { let raw=''; req.on('data', chunk => raw += chunk); req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch (error) { reject(error); } }); }); }
async function api(req, res, path) {
  if (req.method === 'GET' && path === '/api/reports') return send(res, 200, state.items);
  if (req.method === 'GET' && path === '/api/claims') return send(res, 200, state.claims);
  if (req.method === 'POST' && path === '/api/reports') { const input = await body(req); const report = {...input, id:`item-${Date.now()}`, date:new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}), status:input.type === 'FOUND' ? 'AVAILABLE' : 'SEARCHING'}; state.items.unshift(report); persist(); return send(res, 201, report); }
  const claimMatch = path.match(/^\/api\/reports\/([^/]+)\/claims$/);
  if (req.method === 'POST' && claimMatch) { const input = await body(req); const item = state.items.find(entry => entry.id === claimMatch[1]); if (!item) return send(res, 404, {error:'Report not found'}); const claim = {id:`claim-${Date.now()}`, itemId:item.id, itemTitle:item.title, reason:input.reason || '', state:'PENDING', office:'Bronco Student Center front desk'}; state.claims.unshift(claim); item.status='CLAIM_PENDING'; persist(); return send(res, 201, claim); }
  const decisionMatch = path.match(/^\/api\/claims\/([^/]+)$/);
  if (req.method === 'PATCH' && decisionMatch) { const input = await body(req); const claim = state.claims.find(entry => entry.id === decisionMatch[1]); if (!claim || !['APPROVED','REJECTED'].includes(input.state)) return send(res, 400, {error:'Invalid claim decision'}); claim.state=input.state; claim.reviewedAt=new Date().toISOString(); const item=state.items.find(entry => entry.id === claim.itemId); if (item) item.status=input.state === 'APPROVED' ? 'RESERVED' : 'AVAILABLE'; persist(); return send(res, 200, claim); }
  if (req.method === 'POST' && path === '/api/offices/contact') return send(res, 200, {name:'Bronco Student Center front desk', phone:'+1-909-869-2841', email:'lostfound@cpp.edu', message:'Office contact request recorded.'});
  return send(res, 404, {error:'API route not found'});
}
createServer(async (req, res) => { try { const url = new URL(req.url, 'http://localhost'); if (req.method === 'OPTIONS') { res.writeHead(204, {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,PATCH,OPTIONS','Access-Control-Allow-Headers':'Content-Type'}); return res.end(); } if (url.pathname.startsWith('/api/')) return api(req,res,url.pathname); const requested=normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^\.\.(?:[\\/]|$)/,''); const file=join(root,requested); if (!existsSync(file)) { res.writeHead(404); return res.end('Not found'); } res.writeHead(200, {'Content-Type':mime[extname(file)] || 'application/octet-stream'}); createReadStream(file).pipe(res); } catch (error) { send(res, 500, {error:error.message}); } }).listen(8080, '0.0.0.0', () => console.log('BroncoFind product server: http://localhost:8080'));
