const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execSync } = require('child_process');
const express = require('express');
const { WebSocketServer } = require('ws');
require('dotenv').config();

const PORT = Number(process.env.PORT || 3091);
const HOST = '0.0.0.0';
const DATA_DIR = path.join(__dirname, 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'config.json');
const EXAMPLE_CONFIG_PATH = path.join(DATA_DIR, 'config.example.json');

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// --- Config Management ---
function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    const template = fs.readFileSync(EXAMPLE_CONFIG_PATH, 'utf8');
    fs.writeFileSync(CONFIG_PATH, template, 'utf8');
  }
  const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  return {
    adminPin: String(process.env.JARVIS_ADMIN_PIN || raw.adminPin || '123456'),
    ai: {
      provider: raw.ai?.provider || 'auto',
      geminiApiKey: process.env.GEMINI_API_KEY || raw.ai?.geminiApiKey || '',
      geminiModel: raw.ai?.geminiModel || 'gemini-2.5-flash',
      ollamaUrl: process.env.OLLAMA_URL || raw.ai?.ollamaUrl || 'http://127.0.0.1:11434',
      ollamaModel: raw.ai?.ollamaModel || 'llama3.2',
      systemPrompt:
        raw.ai?.systemPrompt ||
        "You are J.A.R.V.I.S. (Just A Rather Very Intelligent System), Tony Stark's Stark Industries AI assistant. Be concise, composed, witty, and technically sharp. Keep responses to 1-3 crisp sentences unless asked for detail."
    },
    homeAssistant: {
      enabled: Boolean(raw.homeAssistant?.enabled && (process.env.HA_URL || raw.homeAssistant?.url) && (process.env.HA_TOKEN || raw.homeAssistant?.token)),
      url: (process.env.HA_URL || raw.homeAssistant?.url || '').replace(/\/+$/, ''),
      token: process.env.HA_TOKEN || raw.homeAssistant?.token || ''
    },
    voice: {
      ttsEnabled: raw.voice?.ttsEnabled !== false,
      wakeWordEnabled: Boolean(raw.voice?.wakeWordEnabled),
      rate: Number(raw.voice?.rate || 1.02),
      pitch: Number(raw.voice?.pitch || 0.92),
      voiceName: raw.voice?.voiceName || ''
    }
  };
}

function saveConfig(nextConfig) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(nextConfig, null, 2), 'utf8');
  config = loadConfig();
}

let config = loadConfig();

// --- Admin Sessions ---
const adminTokens = new Set();
function isAuthorized(req) {
  const token = req.headers['x-jarvis-token'];
  return typeof token === 'string' && adminTokens.has(token);
}

// --- Demo Home Assistant Entities (when HA not yet linked) ---
const demoEntities = [
  { entity_id: 'light.workshop_main', name: 'Workshop Main Lights', domain: 'light', state: 'on', icon: 'LIGHT' },
  { entity_id: 'light.arc_bay_accent', name: 'Arc Bay Perimeter', domain: 'light', state: 'on', icon: 'LIGHT' },
  { entity_id: 'switch.fabricator_power', name: 'Mark Fabricator Grid', domain: 'switch', state: 'on', icon: 'POWER' },
  { entity_id: 'switch.security_perimeter', name: 'Tower Defense Grid', domain: 'switch', state: 'on', icon: 'SHIELD' },
  { entity_id: 'climate.malibu_lab', name: 'Workshop Climate', domain: 'climate', state: '21°C', icon: 'THERM' },
  { entity_id: 'media_player.lab_audio', name: 'Lab Audio Array', domain: 'media_player', state: 'idle', icon: 'AUDIO' }
];

// --- System Telemetry ---
let prevCpu = os.cpus();
function getCpuPercent() {
  const cur = os.cpus();
  let idleDiff = 0;
  let totalDiff = 0;
  for (let i = 0; i < cur.length; i++) {
    const p = prevCpu[i]?.times || { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 };
    const c = cur[i].times;
    const prevTotal = p.user + p.nice + p.sys + p.idle + p.irq;
    const curTotal = c.user + c.nice + c.sys + c.idle + c.irq;
    idleDiff += c.idle - p.idle;
    totalDiff += curTotal - prevTotal;
  }
  prevCpu = cur;
  if (totalDiff <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
}

let cachedDisk = { usedGb: 0, totalGb: 0, percent: 0, lastCheck: 0 };
function getDiskUsage() {
  const now = Date.now();
  if (now - cachedDisk.lastCheck < 15000 && cachedDisk.totalGb > 0) return cachedDisk;
  try {
    const out = execSync("df -BG / | tail -n 1 | awk '{print $2, $3, $5}'", { encoding: 'utf8', timeout: 1500 }).trim();
    const [totalStr, usedStr, pctStr] = out.split(/\s+/);
    cachedDisk = {
      totalGb: parseInt(totalStr, 10) || 0,
      usedGb: parseInt(usedStr, 10) || 0,
      percent: parseInt(pctStr, 10) || 0,
      lastCheck: now
    };
  } catch {
    cachedDisk.lastCheck = now;
  }
  return cachedDisk;
}

function getNetworkNodes() {
  const ifaces = os.networkInterfaces();
  const nodes = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        nodes.push({ iface: name, ip: addr.address, tag: name.startsWith('tailscale') ? 'TAILSCALE' : 'LAN' });
      }
    }
  }
  return nodes;
}

function collectTelemetry() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const memPct = Math.round((usedMem / totalMem) * 100);
  const disk = getDiskUsage();
  const load = os.loadavg().map((n) => Number(n.toFixed(2)));
  return {
    timestamp: new Date().toISOString(),
    hostname: os.hostname(),
    platform: `${os.type()} ${os.arch()}`,
    cores: os.cpus().length,
    cpuPercent: getCpuPercent(),
    memUsedGb: Number((usedMem / 1073741824).toFixed(1)),
    memTotalGb: Number((totalMem / 1073741824).toFixed(1)),
    memPercent: memPct,
    diskUsedGb: disk.usedGb,
    diskTotalGb: disk.totalGb,
    diskPercent: disk.percent,
    loadAvg: load,
    uptimeSec: Math.floor(os.uptime()),
    network: getNetworkNodes(),
    activeProvider: getActiveProviderLabel(),
    haMode: config.homeAssistant.enabled ? 'LIVE' : 'STARK SIM'
  };
}

function getActiveProviderLabel() {
  if (config.ai.provider === 'gemini') return config.ai.geminiApiKey ? 'GEMINI' : 'OFFLINE';
  if (config.ai.provider === 'ollama') return 'OLLAMA';
  if (config.ai.provider === 'offline') return 'OFFLINE';
  if (config.ai.geminiApiKey) return 'GEMINI';
  return 'OLLAMA/LOCAL';
}

// --- WebSocket Broadcast ---
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

function broadcast(type, payload) {
  const msg = JSON.stringify({ type, payload, ts: Date.now() });
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(msg);
  }
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'telemetry', payload: collectTelemetry(), ts: Date.now() }));
  ws.send(JSON.stringify({ type: 'voice_config', payload: config.voice, ts: Date.now() }));
});

setInterval(() => {
  broadcast('telemetry', collectTelemetry());
}, 2000);

// --- AI Providers (Gemini + Ollama + Offline Fallback; NO OpenAI) ---
const chatHistory = [];

async function callGemini(prompt) {
  if (!config.ai.geminiApiKey) throw new Error('Gemini API key not configured');
  const model = config.ai.geminiModel || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.ai.geminiApiKey)}`;
  const body = {
    system_instruction: { parts: [{ text: config.ai.systemPrompt }] },
    contents: [
      ...chatHistory.slice(-8).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
      })),
      { role: 'user', parts: [{ text: prompt }] }
    ],
    generationConfig: { temperature: 0.65, maxOutputTokens: 400 }
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim();
  if (!text) throw new Error('Empty Gemini response');
  return { reply: text, provider: 'GEMINI' };
}

async function callOllama(prompt) {
  const baseUrl = (config.ai.ollamaUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const model = config.ai.ollamaModel || 'llama3.2';
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        { role: 'system', content: config.ai.systemPrompt },
        ...chatHistory.slice(-8),
        { role: 'user', content: prompt }
      ]
    }),
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
  const data = await res.json();
  const text = data?.message?.content?.trim();
  if (!text) throw new Error('Empty Ollama response');
  return { reply: text, provider: 'OLLAMA' };
}

function runOfflineFallback(prompt, telemetry) {
  const p = prompt.toLowerCase();
  if (p.includes('status') || p.includes('diagnostic') || p.includes('telemetry') || p.includes('system')) {
    return {
      reply: `All Stark systems nominal, sir. CPU load is at ${telemetry.cpuPercent}%, memory at ${telemetry.memPercent}% (${telemetry.memUsedGb}/${telemetry.memTotalGb} GB), and primary storage at ${telemetry.diskPercent}%.`,
      provider: 'OFFLINE'
    };
  }
  if (p.includes('time') || p.includes('clock')) {
    return {
      reply: `The current local time is ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}, sir.`,
      provider: 'OFFLINE'
    };
  }
  if (p.includes('house party')) {
    broadcast('protocol', { name: 'HOUSE PARTY PROTOCOL', level: 'gold', detail: 'Deploying Mark VIII through Mark XLII autonomous armor units.' });
    return {
      reply: 'Initiating House Party Protocol, sir. All forty-two autonomous Iron Legion units are online and inbound.',
      provider: 'OFFLINE'
    };
  }
  if (p.includes('clean slate')) {
    broadcast('protocol', { name: 'CLEAN SLATE PROTOCOL', level: 'alert', detail: 'Awaiting secondary biometric confirmation.' });
    return {
      reply: 'Clean Slate Protocol armed, sir. Standing by for your final authorization.',
      provider: 'OFFLINE'
    };
  }
  if (p.includes('security') || p.includes('lockdown') || p.includes('perimeter')) {
    broadcast('protocol', { name: 'PERIMETER LOCKDOWN', level: 'cyan', detail: 'Stark Tower defense grid at 100% integrity.' });
    return {
      reply: 'Perimeter defense grid engaged, sir. All Tailscale and LAN nodes are encrypted and verified.',
      provider: 'OFFLINE'
    };
  }
  if (p.includes('light') && (p.includes('off') || p.includes('on') || p.includes('toggle'))) {
    const target = demoEntities[0];
    target.state = p.includes('off') ? 'off' : p.includes('on') ? 'on' : target.state === 'on' ? 'off' : 'on';
    broadcast('ha_update', { mode: 'STARK SIM', entities: demoEntities });
    return {
      reply: `Workshop main lighting switched ${target.state.toUpperCase()}, sir.`,
      provider: 'OFFLINE'
    };
  }
  if (p.includes('hello') || p.includes('hey jarvis') || p.includes('wake up') || p.includes('online')) {
    return {
      reply: 'At your service, sir. Stark Industries J.A.R.V.I.S. neural core is online and awaiting directives.',
      provider: 'OFFLINE'
    };
  }
  return {
    reply: `Command acknowledged: "${prompt}". Local offline core is active — configure Gemini API or Ollama in the Admin console for full generative reasoning, sir.`,
    provider: 'OFFLINE'
  };
}

async function processJarvisPrompt(prompt) {
  const telemetry = collectTelemetry();
  const mode = config.ai.provider || 'auto';
  let result;

  if (mode === 'offline') {
    result = runOfflineFallback(prompt, telemetry);
  } else if (mode === 'gemini') {
    try {
      result = await callGemini(prompt);
    } catch {
      result = runOfflineFallback(prompt, telemetry);
    }
  } else if (mode === 'ollama') {
    try {
      result = await callOllama(prompt);
    } catch {
      result = runOfflineFallback(prompt, telemetry);
    }
  } else {
    // auto: Gemini -> Ollama -> Offline
    try {
      if (config.ai.geminiApiKey) {
        result = await callGemini(prompt);
      } else {
        throw new Error('No Gemini key');
      }
    } catch {
      try {
        result = await callOllama(prompt);
      } catch {
        result = runOfflineFallback(prompt, telemetry);
      }
    }
  }

  chatHistory.push({ role: 'user', content: prompt });
  chatHistory.push({ role: 'assistant', content: result.reply });
  if (chatHistory.length > 20) chatHistory.splice(0, chatHistory.length - 20);
  return result;
}

// --- API Routes ---
app.get('/api/telemetry', (req, res) => {
  res.json(collectTelemetry());
});

app.get('/api/voice-config', (req, res) => {
  res.json(config.voice);
});

app.post('/api/chat', async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  const source = String(req.body?.source || 'HUD');
  if (!prompt) return res.status(400).json({ error: 'Prompt required' });

  broadcast('jarvis_thinking', { prompt, source });
  try {
    const result = await processJarvisPrompt(prompt);
    const payload = { prompt, reply: result.reply, provider: result.provider, source, ts: new Date().toISOString() };
    broadcast('jarvis_reply', payload);
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/protocol', (req, res) => {
  const name = String(req.body?.name || 'DIAGNOSTICS').toUpperCase();
  const detailMap = {
    'DIAGNOSTICS': 'Full Stark system sweep complete. All primary cores optimal.',
    'HOUSE PARTY': 'Iron Legion Mk VIII–XLII autonomous deployment active.',
    'PERIMETER LOCKDOWN': 'Stark Tower defense grid and encrypted uplinks sealed.',
    'ARC OVERDRIVE': 'Arc Reactor output boosted to 125% capacity.'
  };
  const detail = detailMap[name] || `Protocol ${name} executed.`;
  broadcast('protocol', { name, detail, level: name === 'HOUSE PARTY' ? 'gold' : 'cyan' });
  res.json({ ok: true, name, detail });
});

// --- Home Assistant API ---
app.get('/api/ha/states', async (req, res) => {
  if (!config.homeAssistant.enabled) {
    return res.json({ mode: 'STARK SIM', entities: demoEntities });
  }
  try {
    const r = await fetch(`${config.homeAssistant.url}/api/states`, {
      headers: { Authorization: `Bearer ${config.homeAssistant.token}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) throw new Error(`HA HTTP ${r.status}`);
    const all = await r.json();
    const allowed = new Set(['light', 'switch', 'climate', 'media_player', 'scene', 'fan']);
    const entities = all
      .filter((e) => allowed.has(e.entity_id.split('.')[0]))
      .slice(0, 12)
      .map((e) => ({
        entity_id: e.entity_id,
        name: e.attributes?.friendly_name || e.entity_id,
        domain: e.entity_id.split('.')[0],
        state: e.state,
        icon: e.entity_id.split('.')[0].toUpperCase()
      }));
    res.json({ mode: 'LIVE', entities });
  } catch (err) {
    res.json({ mode: 'STARK SIM', error: err.message, entities: demoEntities });
  }
});

app.post('/api/ha/toggle', async (req, res) => {
  const entityId = String(req.body?.entity_id || '').trim();
  if (!entityId) return res.status(400).json({ error: 'entity_id required' });

  if (!config.homeAssistant.enabled) {
    const item = demoEntities.find((e) => e.entity_id === entityId);
    if (!item) return res.status(404).json({ error: 'Entity not found' });
    if (item.domain === 'climate') {
      item.state = item.state === '21°C' ? '23°C' : '21°C';
    } else if (item.domain === 'media_player') {
      item.state = item.state === 'playing' ? 'idle' : 'playing';
    } else {
      item.state = item.state === 'on' ? 'off' : 'on';
    }
    broadcast('ha_update', { mode: 'STARK SIM', entities: demoEntities });
    return res.json({ ok: true, mode: 'STARK SIM', entity: item });
  }

  try {
    const domain = entityId.split('.')[0];
    const service = domain === 'scene' ? 'turn_on' : domain === 'media_player' ? 'media_play_pause' : 'toggle';
    const r = await fetch(`${config.homeAssistant.url}/api/services/${domain}/${service}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.homeAssistant.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ entity_id: entityId }),
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) throw new Error(`HA HTTP ${r.status}`);
    broadcast('ha_refresh', { entity_id: entityId });
    res.json({ ok: true, mode: 'LIVE', entity_id: entityId });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// --- Admin PIN Auth & Config ---
app.post('/api/admin/verify', (req, res) => {
  const pin = String(req.body?.pin || '');
  const expected = String(config.adminPin);
  const a = Buffer.from(pin.padEnd(6, '\0').slice(0, 6));
  const b = Buffer.from(expected.padEnd(6, '\0').slice(0, 6));
  if (pin.length === 6 && crypto.timingSafeEqual(a, b)) {
    const token = crypto.randomBytes(24).toString('hex');
    adminTokens.add(token);
    return res.json({ verified: true, token });
  }
  return res.status(401).json({ verified: false, error: 'Invalid code, try again' });
});

app.get('/api/admin/config', (req, res) => {
  if (!isAuthorized(req)) return res.status(401).json({ error: 'Unauthorized' });
  res.json({
    ai: {
      provider: config.ai.provider,
      hasGeminiKey: Boolean(config.ai.geminiApiKey),
      geminiModel: config.ai.geminiModel,
      ollamaUrl: config.ai.ollamaUrl,
      ollamaModel: config.ai.ollamaModel,
      systemPrompt: config.ai.systemPrompt
    },
    homeAssistant: {
      enabled: config.homeAssistant.enabled,
      url: config.homeAssistant.url,
      hasToken: Boolean(config.homeAssistant.token)
    },
    voice: config.voice
  });
});

app.post('/api/admin/config', (req, res) => {
  if (!isAuthorized(req)) return res.status(401).json({ error: 'Unauthorized' });
  const body = req.body || {};
  const next = {
    adminPin: body.newPin && /^\d{6}$/.test(body.newPin) ? body.newPin : config.adminPin,
    ai: {
      provider: ['auto', 'gemini', 'ollama', 'offline'].includes(body.ai?.provider) ? body.ai.provider : config.ai.provider,
      geminiApiKey: body.ai?.geminiApiKey !== undefined && body.ai.geminiApiKey !== '' ? String(body.ai.geminiApiKey).trim() : config.ai.geminiApiKey,
      geminiModel: String(body.ai?.geminiModel || config.ai.geminiModel).trim(),
      ollamaUrl: String(body.ai?.ollamaUrl || config.ai.ollamaUrl).trim(),
      ollamaModel: String(body.ai?.ollamaModel || config.ai.ollamaModel).trim(),
      systemPrompt: String(body.ai?.systemPrompt || config.ai.systemPrompt).trim()
    },
    homeAssistant: {
      enabled: Boolean(body.homeAssistant?.enabled),
      url: String(body.homeAssistant?.url ?? config.homeAssistant.url).trim().replace(/\/+$/, ''),
      token: body.homeAssistant?.token !== undefined && body.homeAssistant.token !== '' ? String(body.homeAssistant.token).trim() : config.homeAssistant.token
    },
    voice: {
      ttsEnabled: body.voice?.ttsEnabled !== false,
      wakeWordEnabled: Boolean(body.voice?.wakeWordEnabled),
      rate: Math.max(0.6, Math.min(1.6, Number(body.voice?.rate || 1.02))),
      pitch: Math.max(0.5, Math.min(1.5, Number(body.voice?.pitch || 0.92))),
      voiceName: String(body.voice?.voiceName || '')
    }
  };
  saveConfig(next);
  broadcast('voice_config', config.voice);
  broadcast('telemetry', collectTelemetry());
  res.json({ ok: true });
});

app.get('/api/admin/ollama-models', async (req, res) => {
  if (!isAuthorized(req)) return res.status(401).json({ error: 'Unauthorized' });
  const targetUrl = String(req.query.url || config.ai.ollamaUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  try {
    const r = await fetch(`${targetUrl}/api/tags`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    res.json({ ok: true, models: (data.models || []).map((m) => m.name) });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/ha-test', async (req, res) => {
  if (!isAuthorized(req)) return res.status(401).json({ error: 'Unauthorized' });
  const url = String(req.body?.url || config.homeAssistant.url).replace(/\/+$/, '');
  const token = String(req.body?.token || config.homeAssistant.token);
  if (!url || !token) return res.status(400).json({ ok: false, error: 'URL and token required' });
  try {
    const r = await fetch(`${url}/api/`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(6000)
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    res.json({ ok: true, message: data.message || 'Connected to Home Assistant' });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`J.A.R.V.I.S. Stark Core online on http://${HOST}:${PORT}`);
});
