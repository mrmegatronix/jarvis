(() => {
  const els = {
    clock: document.getElementById('hudClock'),
    providerBadge: document.getElementById('providerBadge'),
    haBadge: document.getElementById('haBadge'),
    ttsToggleBtn: document.getElementById('ttsToggleBtn'),
    hostMeta: document.getElementById('hostMeta'),
    cpuBar: document.getElementById('cpuBar'),
    cpuVal: document.getElementById('cpuVal'),
    memBar: document.getElementById('memBar'),
    memVal: document.getElementById('memVal'),
    diskBar: document.getElementById('diskBar'),
    diskVal: document.getElementById('diskVal'),
    netList: document.getElementById('netList'),
    haGrid: document.getElementById('haGrid'),
    haMeta: document.getElementById('haMeta'),
    reactorCanvas: document.getElementById('reactorCanvas'),
    reactorState: document.getElementById('reactorState'),
    coreStatusMeta: document.getElementById('coreStatusMeta'),
    radarCanvas: document.getElementById('radarCanvas'),
    loadMeta: document.getElementById('loadMeta'),
    uptimeMeta: document.getElementById('uptimeMeta'),
    wsState: document.getElementById('wsState'),
    chatFeed: document.getElementById('chatFeed'),
    cmdForm: document.getElementById('cmdForm'),
    cmdInput: document.getElementById('cmdInput'),
    micBtn: document.getElementById('micBtn'),
    eventLog: document.getElementById('eventLog'),
    footerProtocol: document.getElementById('footerProtocol')
  };

  let voiceConfig = { ttsEnabled: true, wakeWordEnabled: false, rate: 1.02, pitch: 0.92, voiceName: '' };
  let coreMode = 'idle'; // idle | listening | thinking | speaking | overdrive
  let networkNodes = [];

  // --- Blinking Colon Clock ---
  function updateClock() {
    const now = new Date();
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    const s = String(now.getSeconds()).padStart(2, '0');
    els.clock.innerHTML = `${h}<span class="blink-colon">:</span>${m}<span class="blink-colon">:</span>${s}`;
  }
  updateClock();
  setInterval(updateClock, 1000);

  // --- Event Log ---
  function addLog(text, tone = 'cyan') {
    const now = new Date();
    const stamp = now.toTimeString().slice(0, 8);
    const row = document.createElement('div');
    row.className = `log-entry ${tone === 'gold' ? 'gold' : ''}`;
    row.innerHTML = `<span class="log-time">[${stamp}]</span><span class="log-text"></span>`;
    row.querySelector('.log-text').textContent = text;
    els.eventLog.prepend(row);
    while (els.eventLog.children.length > 35) els.eventLog.lastChild.remove();
  }

  // --- Chat Messages ---
  function appendMessage(role, text, badge = '') {
    const div = document.createElement('div');
    div.className = `msg ${role}`;
    const head = document.createElement('div');
    head.className = 'msg-head';
    head.innerHTML = `<span>${role === 'jarvis' ? 'J.A.R.V.I.S.' : 'STARK'}</span><span>${badge || new Date().toTimeString().slice(0, 8)}</span>`;
    const body = document.createElement('div');
    body.textContent = text;
    div.appendChild(head);
    div.appendChild(body);
    els.chatFeed.appendChild(div);
    els.chatFeed.scrollTop = els.chatFeed.scrollHeight;
  }

  // --- TTS Speech ---
  function speak(text) {
    if (!voiceConfig.ttsEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = voiceConfig.rate || 1.02;
      utter.pitch = voiceConfig.pitch || 0.92;
      const voices = window.speechSynthesis.getVoices();
      if (voiceConfig.voiceName) {
        const match = voices.find((v) => v.name === voiceConfig.voiceName);
        if (match) utter.voice = match;
      } else {
        const uk = voices.find((v) => /en-GB/i.test(v.lang) && /male|daniel|george|google/i.test(v.name)) || voices.find((v) => /en-GB/i.test(v.lang));
        if (uk) utter.voice = uk;
      }
      utter.onstart = () => setCoreMode('speaking');
      utter.onend = () => setCoreMode('idle');
      utter.onerror = () => setCoreMode('idle');
      window.speechSynthesis.speak(utter);
    } catch {
      setCoreMode('idle');
    }
  }

  function setCoreMode(mode) {
    coreMode = mode;
    const labels = {
      idle: 'STANDBY',
      listening: 'LISTENING',
      thinking: 'PROCESSING',
      speaking: 'SPEAKING',
      overdrive: 'OVERDRIVE'
    };
    els.reactorState.textContent = labels[mode] || 'ONLINE';
  }

  els.ttsToggleBtn.addEventListener('click', () => {
    voiceConfig.ttsEnabled = !voiceConfig.ttsEnabled;
    els.ttsToggleBtn.textContent = `TTS: ${voiceConfig.ttsEnabled ? 'ON' : 'OFF'}`;
    if (!voiceConfig.ttsEnabled && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    addLog(`Voice synthesis ${voiceConfig.ttsEnabled ? 'enabled' : 'muted'}`);
  });

  // --- Web Speech STT ---
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let listening = false;

  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      listening = true;
      els.micBtn.classList.add('mic-live');
      els.micBtn.textContent = 'LISTENING...';
      setCoreMode('listening');
      addLog('Microphone array active');
    };
    recognition.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        addLog(`Voice directive: ${transcript}`);
        sendPrompt(transcript, 'VOICE');
      }
    };
    recognition.onerror = (e) => {
      addLog(`Voice input error: ${e.error}`, 'gold');
    };
    recognition.onend = () => {
      listening = false;
      els.micBtn.classList.remove('mic-live');
      els.micBtn.textContent = 'MIC VOICE';
      if (coreMode === 'listening') setCoreMode('idle');
    };
  }

  function toggleVoice() {
    if (!recognition) {
      addLog('Web Speech STT unavailable in this browser', 'gold');
      return;
    }
    if (listening) {
      recognition.stop();
    } else {
      try {
        recognition.start();
      } catch {
        // already started
      }
    }
  }

  els.micBtn.addEventListener('click', toggleVoice);
  els.reactorCanvas.addEventListener('click', toggleVoice);

  // --- Command Dispatch ---
  async function sendPrompt(prompt, source = 'HUD') {
    setCoreMode('thinking');
    appendMessage('user', prompt, source);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, source })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      // Reply will also arrive over WebSocket; if WS disconnected, display directly
      if (!ws || ws.readyState !== 1) {
        appendMessage('jarvis', data.reply, data.provider);
        speak(data.reply);
      }
    } catch (err) {
      setCoreMode('idle');
      appendMessage('jarvis', `Neural uplink fault: ${err.message}`, 'ERROR');
    }
  }

  els.cmdForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = els.cmdInput.value.trim();
    if (!val) return;
    els.cmdInput.value = '';
    sendPrompt(val, 'HUD');
  });

  // --- Protocol Buttons ---
  document.querySelectorAll('[data-proto]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const name = btn.getAttribute('data-proto');
      await fetch('/api/protocol', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
    });
  });

  // --- Telemetry Rendering ---
  function formatUptime(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return `UP ${h}h ${m}m`;
  }

  function renderTelemetry(t) {
    els.hostMeta.textContent = `${t.hostname.toUpperCase()} (${t.cores}C)`;
    els.cpuBar.style.width = `${t.cpuPercent}%`;
    els.cpuVal.textContent = `${t.cpuPercent}%`;
    els.memBar.style.width = `${t.memPercent}%`;
    els.memVal.textContent = `${t.memPercent}%`;
    els.diskBar.style.width = `${t.diskPercent}%`;
    els.diskVal.textContent = `${t.diskPercent}%`;
    els.loadMeta.textContent = `LOAD ${t.loadAvg[0]}`;
    els.uptimeMeta.textContent = formatUptime(t.uptimeSec);
    els.providerBadge.textContent = `AI: ${t.activeProvider}`;
    els.haBadge.textContent = `HA: ${t.haMode}`;
    els.haBadge.className = `pill ${t.haMode === 'LIVE' ? 'green' : 'gold'}`;
    els.haMeta.textContent = t.haMode;

    networkNodes = t.network || [];
    els.netList.innerHTML = '';
    for (const n of networkNodes.slice(0, 3)) {
      const item = document.createElement('div');
      item.className = 'net-item';
      item.innerHTML = `<span style="color:var(--cyan)">${n.tag} (${n.iface})</span><span>${n.ip}</span>`;
      els.netList.appendChild(item);
    }
  }

  // --- Home Assistant Matrix ---
  async function loadHomeAssistant() {
    try {
      const res = await fetch('/api/ha/states');
      const data = await res.json();
      renderHomeAssistant(data);
    } catch (err) {
      addLog(`HA sync error: ${err.message}`, 'gold');
    }
  }

  function renderHomeAssistant(data) {
    els.haMeta.textContent = data.mode || 'STARK SIM';
    els.haGrid.innerHTML = '';
    for (const ent of (data.entities || []).slice(0, 8)) {
      const isOn = ['on', 'playing', 'heat', 'cool', 'home', '21°C', '23°C'].includes(String(ent.state).toLowerCase());
      const card = document.createElement('div');
      card.className = `ha-card ${isOn ? 'active' : ''}`;
      card.innerHTML = `
        <div class="ha-top">
          <span class="ha-tag">${ent.icon || ent.domain}</span>
          <span class="ha-state">${ent.state}</span>
        </div>
        <div class="ha-name">${ent.name}</div>
      `;
      card.addEventListener('click', async () => {
        await fetch('/api/ha/toggle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ entity_id: ent.entity_id })
        });
        addLog(`HA toggle: ${ent.name}`);
        loadHomeAssistant();
      });
      els.haGrid.appendChild(card);
    }
  }

  // --- WebSocket Connection ---
  let ws;
  function connectWS() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);
    ws.onopen = () => {
      els.wsState.textContent = 'WS: ONLINE';
      addLog('Stark neural WebSocket connected');
    };
    ws.onclose = () => {
      els.wsState.textContent = 'WS: RETRYING';
      setTimeout(connectWS, 2500);
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'telemetry') renderTelemetry(msg.payload);
      if (msg.type === 'voice_config') {
        voiceConfig = msg.payload;
        els.ttsToggleBtn.textContent = `TTS: ${voiceConfig.ttsEnabled ? 'ON' : 'OFF'}`;
      }
      if (msg.type === 'ha_update') renderHomeAssistant(msg.payload);
      if (msg.type === 'ha_refresh') loadHomeAssistant();
      if (msg.type === 'jarvis_thinking') {
        setCoreMode('thinking');
        if (msg.payload.source !== 'HUD' && msg.payload.source !== 'VOICE') {
          appendMessage('user', msg.payload.prompt, msg.payload.source);
        }
      }
      if (msg.type === 'jarvis_reply') {
        appendMessage('jarvis', msg.payload.reply, msg.payload.provider);
        addLog(`Reply via ${msg.payload.provider}`);
        speak(msg.payload.reply);
        if (!voiceConfig.ttsEnabled) setCoreMode('idle');
      }
      if (msg.type === 'protocol') {
        els.footerProtocol.textContent = `PROTOCOL: ${msg.payload.name}`;
        addLog(`${msg.payload.name}: ${msg.payload.detail}`, msg.payload.level === 'gold' ? 'gold' : 'cyan');
        setCoreMode('overdrive');
        speak(msg.payload.detail);
        setTimeout(() => { if (coreMode === 'overdrive') setCoreMode('idle'); }, 3500);
      }
    };
  }

  // --- Arc Reactor Canvas Animation ---
  const rCtx = els.reactorCanvas.getContext('2d');
  let angle = 0;
  function drawReactor() {
    const w = els.reactorCanvas.width;
    const h = els.reactorCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    rCtx.clearRect(0, 0, w, h);

    const speed = coreMode === 'thinking' ? 0.045 : coreMode === 'speaking' ? 0.032 : coreMode === 'overdrive' ? 0.06 : 0.012;
    angle += speed;

    const primary = coreMode === 'overdrive' ? '#ffb300' : coreMode === 'listening' ? '#ff5252' : '#00e5ff';

    // Outer dashed ring
    rCtx.save();
    rCtx.translate(cx, cy);
    rCtx.rotate(angle);
    rCtx.strokeStyle = primary;
    rCtx.lineWidth = 2;
    rCtx.setLineDash([14, 8]);
    rCtx.beginPath();
    rCtx.arc(0, 0, 145, 0, Math.PI * 2);
    rCtx.stroke();
    rCtx.restore();

    // Counter-rotating segmented ring
    rCtx.save();
    rCtx.translate(cx, cy);
    rCtx.rotate(-angle * 1.4);
    rCtx.strokeStyle = 'rgba(0, 229, 255, 0.55)';
    rCtx.lineWidth = 6;
    for (let i = 0; i < 12; i++) {
      const a0 = (i * Math.PI * 2) / 12;
      rCtx.beginPath();
      rCtx.arc(0, 0, 118, a0, a0 + 0.34);
      rCtx.stroke();
    }
    rCtx.restore();

    // Waveform ring
    rCtx.save();
    rCtx.translate(cx, cy);
    rCtx.strokeStyle = primary;
    rCtx.lineWidth = 2;
    rCtx.beginPath();
    const bars = 48;
    const amp = coreMode === 'speaking' ? 14 : coreMode === 'listening' ? 10 : coreMode === 'thinking' ? 8 : 3;
    for (let i = 0; i <= bars; i++) {
      const a = (i / bars) * Math.PI * 2;
      const wave = Math.sin(a * 6 + angle * 8) * amp;
      const rad = 86 + wave;
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad;
      if (i === 0) rCtx.moveTo(x, y);
      else rCtx.lineTo(x, y);
    }
    rCtx.closePath();
    rCtx.stroke();
    rCtx.restore();

    // Inner Arc Core Glow
    const pulse = 52 + Math.sin(angle * 4) * 4;
    const grad = rCtx.createRadialGradient(cx, cy, 4, cx, cy, pulse + 18);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.35, primary);
    grad.addColorStop(1, 'rgba(0, 229, 255, 0)');
    rCtx.fillStyle = grad;
    rCtx.beginPath();
    rCtx.arc(cx, cy, pulse + 18, 0, Math.PI * 2);
    rCtx.fill();

    // Core inner circle
    rCtx.strokeStyle = '#ffffff';
    rCtx.lineWidth = 2;
    rCtx.beginPath();
    rCtx.arc(cx, cy, 34, 0, Math.PI * 2);
    rCtx.stroke();

    requestAnimationFrame(drawReactor);
  }

  // --- Perimeter Radar Canvas ---
  const radCtx = els.radarCanvas.getContext('2d');
  let sweep = 0;
  function drawRadar() {
    const w = els.radarCanvas.width;
    const h = els.radarCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = 98;
    radCtx.clearRect(0, 0, w, h);

    // Concentric rings
    radCtx.strokeStyle = 'rgba(0, 229, 255, 0.25)';
    radCtx.lineWidth = 1;
    [32, 65, r].forEach((rad) => {
      radCtx.beginPath();
      radCtx.arc(cx, cy, rad, 0, Math.PI * 2);
      radCtx.stroke();
    });

    // Crosshair
    radCtx.beginPath();
    radCtx.moveTo(cx - r, cy);
    radCtx.lineTo(cx + r, cy);
    radCtx.moveTo(cx, cy - r);
    radCtx.lineTo(cx, cy + r);
    radCtx.stroke();

    // Sweep wedge
    sweep += 0.025;
    radCtx.save();
    radCtx.translate(cx, cy);
    radCtx.rotate(sweep);
    const grad = radCtx.createRadialGradient(0, 0, 2, 0, 0, r);
    grad.addColorStop(0, 'rgba(0, 229, 255, 0.45)');
    grad.addColorStop(1, 'rgba(0, 229, 255, 0.02)');
    radCtx.fillStyle = grad;
    radCtx.beginPath();
    radCtx.moveTo(0, 0);
    radCtx.arc(0, 0, r, -0.5, 0);
    radCtx.closePath();
    radCtx.fill();
    radCtx.restore();

    // Blips for network nodes
    networkNodes.forEach((node, idx) => {
      const a = idx * 2.1 + 0.7;
      const dist = 44 + (idx % 2) * 30;
      const bx = cx + Math.cos(a) * dist;
      const by = cy + Math.sin(a) * dist;
      radCtx.fillStyle = node.tag === 'TAILSCALE' ? '#ffb300' : '#00ff88';
      radCtx.beginPath();
      radCtx.arc(bx, by, 4, 0, Math.PI * 2);
      radCtx.fill();
    });

    requestAnimationFrame(drawRadar);
  }

  connectWS();
  loadHomeAssistant();
  drawReactor();
  drawRadar();
  addLog('J.A.R.V.I.S. Stark HUD initialized');
})();
