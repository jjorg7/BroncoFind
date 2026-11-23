import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, GetCommand, UpdateCommand, DeleteCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const REPORTS = process.env.REPORTS_TABLE;
const CLAIMS = process.env.CLAIMS_TABLE;
const MATCHES = process.env.MATCHES_TABLE;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type,authorization', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS' };

const synonyms = {
  headphones: ['headphones', 'headset', 'earbuds', 'airpods', 'earphones'],
  laptop: ['laptop', 'macbook', 'computer', 'notebook'],
  phone: ['phone', 'iphone', 'android', 'smartphone', 'cellphone'],
  charger: ['charger', 'adapter', 'cable', 'power adapter'],
  backpack: ['backpack', 'bookbag', 'bag', 'rucksack'],
  wallet: ['wallet', 'purse', 'card holder'],
  bottle: ['bottle', 'flask', 'water bottle', 'hydro flask']
};
const generic = new Set(['item', 'thing', 'object', 'personal', 'device', 'found', 'lost', 'black', 'white', 'blue', 'red', 'gray', 'grey', 'silver', 'gold']);

function response(statusCode, body) { return { statusCode, headers: cors, body: JSON.stringify(body) }; }
function parseBody(event) { try { return JSON.parse(event.body || '{}'); } catch { return {}; } }
function userId(event) { return event.requestContext?.authorizer?.jwt?.claims?.sub || 'authenticated-user'; }
function terms(value) { return String(value || '').toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 2 && !generic.has(word)); }
function canonicalCategory(report) {
  const value = `${report.title || ''} ${report.category || ''} ${report.description || ''}`.toLowerCase();
  return Object.entries(synonyms).find(([, values]) => values.some(term => value.includes(term)))?.[0] || String(report.category || '').toLowerCase();
}
function score(found, lost) {
  const foundCategory = canonicalCategory(found), lostCategory = canonicalCategory(lost);
  const foundTerms = new Set(terms(`${found.title} ${found.description} ${found.color}`));
  const lostTerms = new Set(terms(`${lost.title} ${lost.description} ${lost.color}`));
  const overlap = [...lostTerms].filter(term => foundTerms.has(term)).length;
  let value = 0;
  if (foundCategory && foundCategory === lostCategory) value += 30;
  if (found.color && lost.color && found.color.toLowerCase() === lost.color.toLowerCase()) value += 15;
  if (found.building && lost.building && found.building.toLowerCase() === lost.building.toLowerCase()) value += 15;
  if (found.room && lost.room && found.room.toLowerCase() === lost.room.toLowerCase()) value += 8;
  value += Math.min(20, overlap * 5);
  if (found.brand && lost.brand && found.brand.toLowerCase() === lost.brand.toLowerCase()) value += 7;
  if (found.model && lost.model && found.model.toLowerCase() === lost.model.toLowerCase()) value += 10;
  const result = Math.min(99, value);
  return { score: result, tier: result >= 80 ? 'HIGH_CONFIDENCE' : result >= 50 ? 'REVIEW' : 'LOW', explanation: { category: foundCategory === lostCategory, keywordOverlap: overlap, color: found.color === lost.color, location: found.building === lost.building } };
}
async function allReports() { const output = await client.send(new ScanCommand({ TableName: REPORTS })); return output.Items || []; }
async function activeMatches() {
  const reports = (await allReports()).filter(report => !['ARCHIVED', 'RETURNED'].includes(report.status));
  const matches = [];
  for (const found of reports.filter(report => report.type === 'FOUND' && ['AVAILABLE', 'CLAIM_PENDING'].includes(report.status))) {
    for (const lost of reports.filter(report => report.type === 'LOST' && report.status === 'SEARCHING')) {
      const result = score(found, lost);
      if (result.score >= 50) matches.push({ id: `${found.id}#${lost.id}`, found, lost, ...result, createdAt: new Date().toISOString() });
    }
  }
  return matches.sort((a, b) => b.score - a.score);
}
async function saveMatches(matches) { await Promise.all(matches.map(match => { const { found, lost, ...stored } = match; return client.send(new PutCommand({ TableName: MATCHES, Item: { ...stored, foundId: found.id, lostId: lost.id } })); })); }
async function rebuildMatches() { const matches = await activeMatches(); await saveMatches(matches); return matches; }

export const handler = async (event) => {
  if (event.requestContext?.http?.method === 'OPTIONS') return response(204, {});
  try {
    const method = event.requestContext?.http?.method || event.httpMethod;
    const path = event.rawPath || event.path || '/';
    if (method === 'GET' && path === '/reports') return response(200, (await allReports()).filter(report => report.status !== 'ARCHIVED'));
    if (method === 'POST' && path === '/reports') {
      const input = parseBody(event); const report = { ...input, id: `item-${Date.now()}`, ownerId: userId(event), date: new Date().toISOString(), createdAt: new Date().toISOString(), status: input.type === 'FOUND' ? 'AVAILABLE' : 'SEARCHING' };
      await client.send(new PutCommand({ TableName: REPORTS, Item: report }));
      const matches = await rebuildMatches(); return response(201, { report, matches: matches.filter(match => match.foundId === report.id || match.lostId === report.id) });
    }
    if (method === 'GET' && path === '/matches') return response(200, await rebuildMatches());
    if (method === 'GET' && path === '/claims') return response(200, (await client.send(new ScanCommand({ TableName: CLAIMS }))).Items || []);
    const reportClaim = path.match(/^\/reports\/([^/]+)\/claims$/);
    if (method === 'POST' && reportClaim) {
      const item = await client.send(new GetCommand({ TableName: REPORTS, Key: { id: reportClaim[1] } })); if (!item.Item) return response(404, { error: 'Report not found' });
      const input = parseBody(event); const claim = { id: `claim-${Date.now()}`, itemId: reportClaim[1], itemTitle: item.Item.title, claimantId: userId(event), reason: input.reason || '', state: 'PENDING', office: 'Bronco Student Center front desk', createdAt: new Date().toISOString() };
      await client.send(new PutCommand({ TableName: CLAIMS, Item: claim })); await client.send(new UpdateCommand({ TableName: REPORTS, Key: { id: reportClaim[1] }, UpdateExpression: 'SET #status = :status', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':status': 'CLAIM_PENDING' } })); return response(201, claim);
    }
    const claimPath = path.match(/^\/claims\/([^/]+)$/);
    if (method === 'PATCH' && claimPath) {
      const input = parseBody(event); if (!['APPROVED', 'REJECTED'].includes(input.state)) return response(400, { error: 'Invalid claim decision' });
      const existing = await client.send(new GetCommand({ TableName: CLAIMS, Key: { id: claimPath[1] } })); if (!existing.Item) return response(404, { error: 'Claim not found' });
      const claim = { ...existing.Item, state: input.state, reviewedAt: new Date().toISOString(), reviewerId: userId(event) }; await client.send(new PutCommand({ TableName: CLAIMS, Item: claim })); await client.send(new UpdateCommand({ TableName: REPORTS, Key: { id: claim.itemId }, UpdateExpression: 'SET #status = :status', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':status': input.state === 'APPROVED' ? 'RESERVED' : 'AVAILABLE' } })); return response(200, claim);
    }
    const reportPath = path.match(/^\/reports\/([^/]+)$/);
    if (method === 'PATCH' && reportPath) {
      const input = parseBody(event); if (!['ARCHIVED', 'RETURNED', 'AVAILABLE', 'SEARCHING'].includes(input.status)) return response(400, { error: 'Invalid report status' });
      await client.send(new UpdateCommand({ TableName: REPORTS, Key: { id: reportPath[1] }, UpdateExpression: 'SET #status = :status', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':status': input.status } })); return response(200, { id: reportPath[1], status: input.status });
    }
    if (method === 'DELETE' && reportPath) { await client.send(new DeleteCommand({ TableName: REPORTS, Key: { id: reportPath[1] } })); return response(200, { id: reportPath[1], deleted: true }); }
    const matchPath = path.match(/^\/matches\/([^/]+)\/([^/]+)$/);
    if (method === 'PATCH' && matchPath) {
      const input = parseBody(event); if (!['APPROVED', 'REJECTED'].includes(input.decision)) return response(400, { error: 'Invalid match decision' });
      const matchId = `${matchPath[1]}#${matchPath[2]}`;
      await client.send(new UpdateCommand({ TableName: MATCHES, Key: { id: matchId }, UpdateExpression: 'SET decision = :decision, decidedAt = :decidedAt, reviewerId = :reviewerId', ExpressionAttributeValues: { ':decision': input.decision, ':decidedAt': new Date().toISOString(), ':reviewerId': userId(event) } }));
      if (input.decision === 'APPROVED') {
        await client.send(new UpdateCommand({ TableName: REPORTS, Key: { id: matchPath[1] }, UpdateExpression: 'SET #status = :status', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':status': 'RESERVED' } }));
        await client.send(new UpdateCommand({ TableName: REPORTS, Key: { id: matchPath[2] }, UpdateExpression: 'SET matchAlert = :alert, alertStatus = :alertStatus, matchedFoundId = :foundId', ExpressionAttributeValues: { ':alert': 'A possible match for your lost item has been found. Please visit the University Library desk with a private identifying detail to verify and pick it up.', ':alertStatus': 'UNREAD', ':foundId': matchPath[1] } }));
      }
      return response(200, { id: matchId, decision: input.decision });
    }
    return response(404, { error: 'API route not found' });
  } catch (error) { console.error(error); return response(500, { error: 'Backend request failed' }); }
};
