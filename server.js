// server.js — APIVoid wrapper for Microsoft Copilot for Security
const express = require('express');
const cors    = require('cors');
const app     = express();
app.use(express.json());
app.use(cors());

// ── Config ───────────────────────────────────────────────────
const APIVOID_API_KEY = process.env.APIVOID_API_KEY || 'YOUR_APIVOID_API_KEY';
const PORT            = process.env.PORT             || 8080;
const APIVOID_BASE    = 'https://api.apivoid.com/v2';
const CONCURRENCY     = Number(process.env.CONCURRENCY   || 5);  // calls at once
const MAX_BATCH_SIZE  = Number(process.env.MAX_BATCH_SIZE || 0); // 0 = unlimited

// ── Core APIVoid caller ──────────────────────────────────────
async function callAPIVoid(endpoint, body) {
  const res = await fetch(`${APIVOID_BASE}/${endpoint}`, {
    method:  'POST',
    headers: { 'X-API-Key': APIVOID_API_KEY, 'Content-Type': 'application/json' },
    body:    JSON.stringify(body)
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`APIVoid ${endpoint} failed (${res.status}): ${err}`);
  }
  return res.json();
}

// ── Batch runner — processes any number of items in chunks ───
async function runBatch(items, keyField, endpoint) {
  if (!items || !Array.isArray(items)) throw new Error('Field must be an array');
  if (items.length === 0) throw new Error('Array is empty');
  if (MAX_BATCH_SIZE > 0 && items.length > MAX_BATCH_SIZE) {
    throw new Error(`Max ${MAX_BATCH_SIZE} items per batch`);
  }
  const results = new Array(items.length);
  for (let i = 0; i < items.length; i += CONCURRENCY) {
    const chunk = items.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(
      chunk.map(value => callAPIVoid(endpoint, { [keyField]: value }))
    );
    settled.forEach((r, j) => {
      const idx = i + j;
      results[idx] = {
        [keyField]: items[idx],
        status: r.status === 'fulfilled' ? 'success' : 'failed',
        data:   r.status === 'fulfilled' ? r.value   : null,
        error:  r.status === 'rejected'  ? (r.reason?.message || String(r.reason)) : null
      };
    });
  }
  return results;
}

function batchResponse(items, results) {
  return {
    total:   items.length,
    success: results.filter(r => r.status === 'success').length,
    failed:  results.filter(r => r.status === 'failed').length,
    results
  };
}

// ── Health ───────────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// ── 1. URL reputation ────────────────────────────────────────
app.post('/url-reputation', async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'Missing required field: url' });
  try { res.json(await callAPIVoid('url-reputation', { url })); }
  catch (err) { res.status(500).json({ error: err.message }); }
});
app.post('/url-reputation-batch', async (req, res) => {
  try {
    const results = await runBatch(req.body.urls, 'url', 'url-reputation');
    res.json(batchResponse(req.body.urls, results));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// ── 2. Domain reputation ─────────────────────────────────────
app.post('/domain-reputation', async (req, res) => {
  const { host } = req.body;
  if (!host) return res.status(400).json({ error: 'Missing required field: host' });
  try { res.json(await callAPIVoid('domain-reputation', { host })); }
  catch (err) { res.status(500).json({ error: err.message }); }
});
app.post('/domain-reputation-batch', async (req, res) => {
  try {
    const results = await runBatch(req.body.hosts, 'host', 'domain-reputation');
    res.json(batchResponse(req.body.hosts, results));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// ── 3. Domain age ────────────────────────────────────────────
app.post('/domain-age', async (req, res) => {
  const { host } = req.body;
  if (!host) return res.status(400).json({ error: 'Missing required field: host' });
  try { res.json(await callAPIVoid('domain-age', { host })); }
  catch (err) { res.status(500).json({ error: err.message }); }
});
app.post('/domain-age-batch', async (req, res) => {
  try {
    const results = await runBatch(req.body.hosts, 'host', 'domain-age');
    res.json(batchResponse(req.body.hosts, results));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

// ── 4. IP reputation ─────────────────────────────────────────
app.post('/ip-reputation', async (req, res) => {
  const { ip } = req.body;
  if (!ip) return res.status(400).json({ error: 'Missing required field: ip' });
  try { res.json(await callAPIVoid('ip-reputation', { ip })); }
  catch (err) { res.status(500).json({ error: err.message }); }
});
app.post('/ip-reputation-batch', async (req, res) => {
  try {
    const results = await runBatch(req.body.ips, 'ip', 'ip-reputation');
    res.json(batchResponse(req.body.ips, results));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.listen(PORT, () => console.log(`APIVoid wrapper running on port ${PORT}`));
COPY
