# AccessPilot 🎤

> **Navigate ANY website using your voice.** Powered by Gemini multimodal AI and Chrome's Web Speech API.

AccessPilot is an accessibility-first Chrome Extension (Manifest V3) + Google Cloud Run backend that lets users control any webpage with voice commands. It is fully keyboard-navigable, screen-reader friendly, and works in mock mode without any API key.

---

## Architecture

```mermaid
flowchart TD
    subgraph Browser["Chrome Browser"]
        SP["Side Panel UI\n(sidepanel.ts)\n- Start/Stop voice\n- Quick action buttons\n- Command history"]
        BG["Background\nService Worker\n(background.ts)\n- Message relay\n- captureVisibleTab"]
        CS["Content Script\n(contentScript.ts)\n- Focus ring overlay\n- Readability mode\n- Action executor\n- Next-element nav"]
    end

    subgraph GCP["Google Cloud Run"]
        SV["AccessPilot Server\n(Express + TypeScript)\nPOST /plan"]
        GM["Gemini 1.5 Flash\n(multimodal)"]
    end

    User["User (voice)"] -- speaks --> SP
    SP -- Web Speech API transcript --> SP
    SP -- GET_SCREENSHOT --> BG
    BG -- captureVisibleTab --> BG
    BG -- screenshot dataUrl --> SP
    SP -- POST /plan --> SV
    SV -- prompt + screenshot --> GM
    GM -- ActionPlan JSON --> SV
    SV -- ActionPlan JSON --> SP
    SP -- EXECUTE_PLAN --> BG
    BG -- relays to tab --> CS
    CS -- focus/click/scroll/type --> Page["Web Page DOM"]
    CS -- SPEAK text --> BG
    BG -- chrome.tts.speak --> User
```

---

## Repository Structure

```
AccessPilot/
├── extension/
│   ├── public/
│   │   ├── manifest.json      MV3 manifest
│   │   ├── sidepanel.html     Side panel markup
│   │   ├── sidepanel.css      Accessible dark-mode styles
│   │   └── icons/             PNG icons (16, 48, 128)
│   ├── src/
│   │   ├── types.ts           Shared ActionPlan types
│   │   ├── background.ts      Service worker: relay + screenshots
│   │   ├── sidepanel.ts       UI logic: voice, history, backend
│   │   └── contentScript.ts   DOM executor + overlays
│   ├── dist/                  Built output – load THIS in Chrome
│   ├── package.json
│   ├── tsconfig.json
│   └── webpack.config.js
├── server/
│   ├── src/
│   │   ├── types.ts           ActionPlan schema
│   │   ├── prompt.ts          Gemini system prompt
│   │   ├── gemini.ts          Gemini SDK + mock mode
│   │   └── index.ts           Express server
│   ├── Dockerfile
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── scripts/
│   └── make-icons.js
├── Makefile
├── .gitignore
└── README.md
```

---

## Quick Start – Local Development

### Prerequisites

- Node.js 20+
- Chrome 114+ (for Side Panel API)
- `make` (optional)

### 1. Install dependencies

```bash
make install
# or:
npm install --prefix extension
npm install --prefix server
```

### 2. Build the extension

```bash
make build-extension
# outputs to extension/dist/
```

### 3. Start the backend (mock mode – no API key needed)

```bash
make dev-server
# server starts on http://localhost:8080
```

### 4. Load the extension in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** → select `extension/dist/`
4. Click the AccessPilot toolbar icon to open the Side Panel

### 5. Use it

1. Navigate to any website
2. Click **Start Voice** or press `Space` in the panel
3. Say: **"scroll down"**, **"next"**, **"find login"**, etc.

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `GEMINI_API_KEY` | *(empty = mock mode)* | Google AI Studio API key |
| `GEMINI_MODEL` | `gemini-1.5-flash` | Gemini model |
| `PORT` | `8080` | Server port |
| `GCLOUD_PROJECT` | – | GCP project ID |
| `GCLOUD_REGION` | `us-central1` | Cloud Run region |
| `CLOUD_RUN_SERVICE` | `accesspilot-server` | Service name |

Copy `server/.env.example` → `server/.env`.

---

## Supported Voice Commands

| Command | Action |
|---------|--------|
| `scroll down` | Scroll 400px down |
| `scroll up` | Scroll 400px up |
| `next` | Focus next actionable element |
| `back` | Browser history back |
| `read` | Read screen content via TTS |
| `increase readability` | Toggle readability mode |
| `find login` | Focus login/email input |
| `click <label>` | Click element by label (Gemini) |
| `type <text> in <field>` | Type into field (Gemini) |

---

## ActionPlan Schema

```json
{
  "speak": "Short sentence spoken to the user",
  "actions": [
    { "type": "FOCUS",    "selector": "CSS selector|null", "bbox": [x,y,w,h], "description": "..." },
    { "type": "CLICK",    "selector": "...", "bbox": null, "description": "..." },
    { "type": "TYPE",     "selector": "...", "text": "hello" },
    { "type": "SCROLL",   "direction": "DOWN", "amount": 400 },
    { "type": "GO_BACK" },
    { "type": "GO_FORWARD" },
    { "type": "READ_SCREEN" },
    { "type": "TOGGLE_READABILITY", "enabled": true }
  ],
  "warnings": []
}
```

---

## API Reference

### `GET /healthz`
Returns `{ "status": "ok" }`.

### `POST /plan`

```bash
curl -X POST http://localhost:8080/plan \
  -H "Content-Type: application/json" \
  -d '{"commandText":"find login","screenshotBase64":"","url":"https://github.com"}'
```

---

## Deploy to Google Cloud Run

```bash
# One-time setup
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
make gcloud-setup

# Deploy (set GEMINI_API_KEY + GCLOUD_PROJECT in server/.env first)
make deploy

# Get your URL
make deploy-url
```

Then paste the Cloud Run URL into the extension's **Backend URL** field and uncheck Mock mode.

---

## Getting a Gemini API Key

1. Go to [Google AI Studio](https://aistudio.google.com/app/apikey)
2. Click **Create API key**
3. Add to `server/.env` as `GEMINI_API_KEY=...`

---

## Accessibility Features

- All controls keyboard-accessible (`Tab` + `Space` for voice)
- `aria-live="polite"` status region for screen readers
- High-contrast 3px focus ring on every interactive element
- Content script injects a purple focus ring overlay on page elements
- Readability mode: larger fonts, higher contrast, reduced motion
- `rem` units throughout – works at 200% zoom
- `prefers-reduced-motion` respected for all animations/scrolls
- `forced-colors: active` (Windows high contrast) supported

---

## Demo Script

```
1. Open https://wikipedia.org
2. Say: "scroll down"          → page scrolls
3. Say: "next"                 → focus ring moves to next link, TTS reads it
4. Say: "increase readability" → font size and contrast increase
5. Say: "read"                 → TTS reads page excerpt
6. Say: "back"                 → browser goes back
```

---

## Makefile Reference

```
make install          Install all dependencies
make dev-server       Backend watch mode
make build-extension  Compile extension
make dev-extension    Extension watch mode
make test-plan        Smoke-test POST /plan
make test-health      Server health check
make docker-build     Build Docker image
make docker-run       Run image locally
make gcloud-setup     Enable GCP APIs
make deploy           Deploy to Cloud Run
make deploy-url       Print service URL
```

---

## License

MIT
