# J.A.R.V.I.S. — Stark Industries Tactical HUD

Stark Industries 1080p Holographic HUD, Voice & AI Assistant (**Gemini API + Local Ollama + Offline Stark Core**), Home Assistant Smart Home Matrix, System/Network Diagnostics, PIN-Gated Admin Console, and Mobile Remote.

## Endpoints (Port 3090)
- **Live Display (Tailscale):** `http://100.114.224.85:3090/`
- **Live Display (LAN):** `http://192.168.1.221:3090/`
- **Admin Panel (Tailscale):** `http://100.114.224.85:3090/admin.html` (Default PIN: `123456`)
- **Admin Panel (LAN):** `http://192.168.1.221:3090/admin.html`
- **Mobile Remote (Tailscale):** `http://100.114.224.85:3090/remote.html`
- **Mobile Remote (LAN):** `http://192.168.1.221:3090/remote.html`

## Run
```bash
npm install
npm start
```
