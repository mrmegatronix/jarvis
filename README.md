# J.A.R.V.I.S. // Stark Industries HUD

Stark Industries 1080p Holographic HUD, Voice & AI Assistant (Gemini API + Local Ollama + Offline Stark Command Core), Home Assistant Smart Home Matrix, System & Network Diagnostics, PIN-Gated Admin Console, and Mobile Remote.

## Features
- **1080p Stark Holographic HUD (`/`):** Animated Arc Reactor core with reactive neural/voice waveform, live host CPU/RAM/disk/network diagnostics, perimeter radar, blinking-colon clock, and real-time event stream.
- **Multi-Backend AI Assistant:** Supports **Gemini API**, **Local Ollama**, and **Offline Stark Command Core** with automatic fallback.
- **Voice STT & TTS:** Browser Web Speech recognition + J.A.R.V.I.S. speech synthesis synced via WebSockets.
- **Home Assistant Integration:** Connects to any Home Assistant instance via URL + Long-Lived Access Token (configured in Admin), with interactive Stark Workshop simulation mode when unlinked.
- **PIN-Gated Admin Console (`/admin.html`):** 6-digit segmented PIN verification gate (default `123456`, rotatable in Admin).
- **Mobile Remote (`/remote.html`):** Touch-friendly remote dispatcher synced live to the 1080p HUD.

## Run
```bash
npm install
npm start
```
Default port: `3091`.
