// Karuchi Health - fetches website statistics for the public dashboard (/inspectiondashboard).
// Runs in GitHub Actions every 6 hours. Zero dependencies (Node 20+).
//
// Env:  ACCESS_TOKEN   Google access token (keyless, from google-github-actions/auth)
//       GOOGLE_SA_KEY  optional fallback: service-account JSON key
//       GA_PROPERTY    GA4 property number, e.g. 412345678
//       SC_SITE        Search Console property, e.g. sc-domain:karuchihealth.com
//       SITE_URL       https://karuchihealth.com
// Writes data/dashboard.json (aggregated numbers only - no personal data).
import { createSign } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const key = JSON.parse(process.env.GOOGLE_SA_KEY || '{}');
const PROPERTY = process.env.GA_PROPERTY, SC_SITE = process.env.SC_SITE, SITE = (process.env.SITE_URL || '').replace(/\/$/, '');
if ((!process.env.ACCESS_TOKEN && !key.client_email) || !PROPERTY) { console.error('Missing Google sign-in (ACCESS_TOKEN) or GA_PROPERTY variable.'); process.exit(1); }

/* ---- service-account access token (JWT bearer flow) ---- */
const b64u = s => Buffer.from(s).toString('base64url');
async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = createSign('RSA-SHA256').update(head + '.' + claim).sign(key.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claim + '.' + sig }) });
  const j = await r.json(); if (!r.ok) throw new Error('token: ' + JSON.stringify(j)); return j.access_token;
}
const token = process.env.ACCESS_TOKEN || await accessToken();
async function api(url, body) {
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json(); if (!r.ok) throw new Error(url.split('?')[0] + ': ' + ((j.error && j.error.message) || r.status)); return j;
}

/* ---- Google Analytics 4 ---- */
async function ga(days, reports) {
  const j = await api(`https://analyticsdata.googleapis.com/v1beta/properties/${PROPERTY}:batchRunReports`, { requests: reports.map(r => ({
    dateRanges: [{ startDate: days + 'daysAgo', endDate: 'today' }], dimensions: (r.d || []).map(name => ({ name })), metrics: r.m.map(name => ({ name })),
    orderBys: r.d && r.d[0] === 'date' ? [{ dimension: { dimensionName: 'date' } }] : [{ metric: { metricName: r.m[0] }, desc: true }], limit: r.limit || 10,
  })) });
  return j.reports.map(rep => (rep.rows || []).map(row => (row.dimensionValues || []).map(v => v.value).concat(row.metricValues.map(v => +v.value))));
}
async function gaRange(days) {
  const a = await ga(days, [
    { m: ['activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'averageSessionDuration', 'engagementRate'], limit: 1 },
    { d: ['date'], m: ['activeUsers', 'sessions'], limit: 100 },
    { d: ['country'], m: ['activeUsers'] }, { d: ['region'], m: ['activeUsers'] }, { d: ['city'], m: ['activeUsers'] }]);
  const b = await ga(days, [
    { d: ['userAgeBracket'], m: ['activeUsers'] }, { d: ['userGender'], m: ['activeUsers'] }, { d: ['deviceCategory'], m: ['activeUsers'] },
    { d: ['sessionSourceMedium'], m: ['sessions'] }, { d: ['eventName'], m: ['eventCount'], limit: 20 }]);
  const c = await ga(days, [{ d: ['pagePath'], m: ['screenPageViews'], limit: 12 }]);
  return a.concat(b, c);
}

/* ---- Search Console ---- */
const ymd = d => d.toISOString().slice(0, 10);
async function sc(days, dimensions, rowLimit) {
  if (!SC_SITE) return [];
  const j = await api(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SC_SITE)}/searchAnalytics/query`,
    { startDate: ymd(new Date(Date.now() - days * 864e5)), endDate: ymd(new Date()), dimensions, rowLimit });
  return j.rows || [];
}
async function scRange(days) { return [await sc(days, ['date'], 120), await sc(days, ['query'], 15), await sc(days, [], 1)]; }
async function inspectAll() {
  if (!SC_SITE || !SITE) return [];
  const xml = await (await fetch(SITE + '/sitemap.xml')).text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  const out = [];
  for (const u of urls) {
    try { const j = await api('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', { inspectionUrl: u, siteUrl: SC_SITE }); const s = j.inspectionResult.indexStatusResult; out.push([u, { verdict: s.verdict, coverageState: s.coverageState, lastCrawlTime: s.lastCrawlTime }]); }
    catch (e) { out.push([u, { verdict: 'ERROR', coverageState: String(e.message).slice(0, 120) }]); }
  }
  return out;
}

/* ---- run (each part fails on its own, so one problem never blanks the whole dashboard) ---- */
const safe = async (label, f, fallback) => { try { return await f(); } catch (e) { console.warn('WARN', label, e.message); errors.push(label + ': ' + e.message); return fallback; } };
const errors = [];
const data = { updated: new Date().toISOString(), ranges: {}, inspect: [], live: null, errors };
for (const d of [7, 28, 90]) data.ranges[d] = { ga: await safe('analytics ' + d + 'd', () => gaRange(d), null), sc: await safe('search ' + d + 'd', () => scRange(d), null) };
data.live = await safe('realtime', async () => { const j = await api(`https://analyticsdata.googleapis.com/v1beta/properties/${PROPERTY}:runRealtimeReport`, { metrics: [{ name: 'activeUsers' }] }); return j.rows ? +j.rows[0].metricValues[0].value : 0; }, null);
data.inspect = await safe('url inspection', inspectAll, []);
mkdirSync('data', { recursive: true });
writeFileSync('data/dashboard.json', JSON.stringify(data));
console.log('dashboard.json written', errors.length ? `with ${errors.length} warning(s)` : 'OK');
