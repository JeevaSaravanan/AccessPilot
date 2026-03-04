// =====================================================
// AccessPilot – Side Panel UI Logic
// Handles:
//   • Button interactions (keyboard and mouse)
//   • Voice recording via Web Speech API
//   • Backend /plan requests
//   • History list management
//   • Settings persistence
// =====================================================

import type {
  ActionPlan,
  ExtSettings,
  QuickAction,
} from "./types";
import { DEFAULT_SETTINGS } from "./types";

// ── DOM refs ──────────────────────────────────────────
const $status       = document.getElementById("status-region")!  as HTMLElement;
const $btnVoice     = document.getElementById("btn-voice")        as HTMLButtonElement;
const $micRing      = document.getElementById("mic-ring")!        as HTMLElement;
const $micLabel     = document.getElementById("mic-label")!       as HTMLElement;
const $btnNext      = document.getElementById("btn-next")         as HTMLButtonElement;
const $btnBack      = document.getElementById("btn-back")         as HTMLButtonElement;
const $btnScrollDn  = document.getElementById("btn-scroll-dn")   as HTMLButtonElement;
const $btnScrollUp  = document.getElementById("btn-scroll-up")   as HTMLButtonElement;
const $btnRead      = document.getElementById("btn-read")         as HTMLButtonElement;
const $btnReadabil  = document.getElementById("btn-readabil")     as HTMLButtonElement;
const $btnClear     = document.getElementById("btn-clear-history") as HTMLButtonElement;
const $inputBackend = document.getElementById("input-backend-url") as HTMLInputElement;
const $chkMock      = document.getElementById("chk-mock")         as HTMLInputElement;
const $historyList  = document.getElementById("history-list")     as HTMLOListElement;

// ── State ─────────────────────────────────────────────
let settings: ExtSettings = { ...DEFAULT_SETTINGS };
let isListening = false;
let recognition: InstanceType<typeof webkitSpeechRecognition> | null = null;
let readabilityOn = false;

// ── Init ──────────────────────────────────────────────
(async function init() {
  // Load persisted settings
  const stored = await chrome.storage.local.get(["backendUrl", "mockMode"]);
  if (stored.backendUrl) settings.backendUrl = stored.backendUrl;
  if (stored.mockMode !== undefined) settings.mockMode = stored.mockMode;

  $inputBackend.value = settings.backendUrl;
  $chkMock.checked    = settings.mockMode;

  bindEvents();
  setStatus("Ready — press Space or tap the mic to begin.", "idle");
})();

// ── Event binding ─────────────────────────────────────
function bindEvents() {
  // Voice toggle
  $btnVoice.addEventListener("click", toggleVoice);

  // Keyboard shortcut: Space anywhere in the panel = toggle voice
  document.addEventListener("keydown", (e) => {
    // Only if not typing in an input
    if (document.activeElement?.tagName === "INPUT") return;
    if (e.code === "Space") { e.preventDefault(); toggleVoice(); }
  });

  // Quick action buttons
  $btnNext.addEventListener("click",     () => sendQuickAction("NEXT"));
  $btnBack.addEventListener("click",     () => sendQuickAction("BACK"));
  $btnScrollDn.addEventListener("click", () => sendQuickAction("SCROLL_DOWN"));
  $btnScrollUp.addEventListener("click", () => sendQuickAction("SCROLL_UP"));
  $btnRead.addEventListener("click",     () => sendQuickAction("READ"));
  $btnReadabil.addEventListener("click", toggleReadability);
  $btnClear.addEventListener("click",    clearHistory);

  // Settings auto-save
  $inputBackend.addEventListener("change", saveSettings);
  $chkMock.addEventListener("change",     saveSettings);
}

// ── Status helper ─────────────────────────────────────
type StatusMode = "idle" | "listening" | "working" | "error";

function setStatus(text: string, mode: StatusMode = "idle") {
  // Use textContent (never innerHTML) so screen readers get clean text
  $status.textContent = text;
  $status.setAttribute("data-mode", mode);
}

// ── Settings persistence ──────────────────────────────
async function saveSettings() {
  settings.backendUrl = $inputBackend.value.trim() || DEFAULT_SETTINGS.backendUrl;
  settings.mockMode   = $chkMock.checked;
  await chrome.storage.local.set({
    backendUrl: settings.backendUrl,
    mockMode:   settings.mockMode,
  });
}

// ── Voice toggle ──────────────────────────────────────
function toggleVoice() {
  if (isListening) {
    stopListening();
  } else {
    startListening();
  }
}

function startListening() {
  const SpeechRecognitionImpl: typeof webkitSpeechRecognition | undefined =
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition;

  if (!SpeechRecognitionImpl) {
    setStatus("Web Speech API not available in this browser.", "error");
    addHistory("—", "Speech API unavailable", "error");
    return;
  }

  recognition = new SpeechRecognitionImpl();
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.continuous = false; // one utterance at a time; simpler UX

  recognition.onstart = () => {
    isListening = true;
    $btnVoice.setAttribute("aria-pressed", "true");
    $btnVoice.setAttribute("aria-label", "Stop voice input — keyboard shortcut: Space");
    $micRing.classList.add("ap-mic-ring--active");
    $micLabel.textContent = "Listening…";
    setStatus("Listening — speak your command.", "listening");
  };

  recognition.onresult = async (event: SpeechRecognitionEventMap["result"]) => {
    const last = event.results[event.results.length - 1];
    const transcript = last[0].transcript.trim();

    if (!last.isFinal) {
      setStatus(`Hearing: "${transcript}"`, "listening");
      return;
    }

    // Final transcript → run the command
    stopListening();
    await handleCommand(transcript);
  };

  recognition.onerror = (event: SpeechRecognitionEventMap["error"]) => {
    stopListening();
    const msg = `Speech error: ${event.error}`;
    setStatus(`Error: ${msg}`, "error");
    addHistory("—", msg, "error");
  };

  recognition.onend = () => {
    // Might fire after error; ensure UI is consistent
    if (isListening) stopListening();
  };

  recognition.start();
}

function stopListening() {
  recognition?.stop();
  recognition = null;
  isListening = false;
  $btnVoice.setAttribute("aria-pressed", "false");
  $btnVoice.setAttribute("aria-label", "Start voice input — keyboard shortcut: Space");
  $micRing.classList.remove("ap-mic-ring--active");
  $micLabel.textContent = "Tap mic or press Space";
  if ($status.getAttribute("data-mode") !== "working") {
    setStatus("Ready — press Space or tap the mic to begin.", "idle");
  }
}

// ── Command handling ──────────────────────────────────
async function handleCommand(commandText: string) {
  setStatus(`Processing: "${commandText}"…`, "working");

  // 1. Capture screenshot
  let screenshotBase64 = "";
  let currentUrl = "";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    currentUrl = tab?.url ?? "";
    const dataUrl = await new Promise<string>((res, rej) => {
      chrome.runtime.sendMessage({ type: "GET_SCREENSHOT" }, (resp) => {
        if (chrome.runtime.lastError) return rej(chrome.runtime.lastError);
        if (resp?.type === "SCREENSHOT_RESULT") res(resp.dataUrl);
        else rej(resp?.message ?? "Screenshot failed");
      });
    });
    // Strip the data:image/jpeg;base64, prefix
    screenshotBase64 = dataUrl.split(",")[1] ?? "";
  } catch (err) {
    console.warn("[AccessPilot] Screenshot failed:", err);
    // Non-fatal: proceed without screenshot
  }

  // 2. POST to backend /plan (or mock)
  let plan: ActionPlan;
  try {
    plan = await fetchPlan(commandText, screenshotBase64, currentUrl);
  } catch (err) {
    const msg = `Backend error: ${String(err)}`;
    setStatus(`Backend error: ${msg}`, "error");
    addHistory(commandText, msg, "error");
    return;
  }

  // 3. Announce the spoken response
  if (plan.speak) {
    setStatus(plan.speak, "working");
    speakText(plan.speak);
  }

  // 4. Execute plan on page
  chrome.runtime.sendMessage({ type: "EXECUTE_PLAN", plan });

  // 5. Log to history
  addHistory(commandText, plan.speak || "(no speech)", "success");

  // 6. Reset status after a moment
  setTimeout(() => {
    if (!isListening) setStatus("Ready — press Space or tap the mic to begin.", "idle");
  }, 2500);
}

// ── Backend request ───────────────────────────────────
async function fetchPlan(
  commandText: string,
  screenshotBase64: string,
  url: string
): Promise<ActionPlan> {
  if (settings.mockMode) {
    return buildMockPlan(commandText);
  }

  const endpoint = `${settings.backendUrl}/plan`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ commandText, screenshotBase64, url }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`HTTP ${res.status}: ${body}`);
  }

  const data = await res.json();
  return data as ActionPlan;
}

// ── Mock mode – local responses without API key ───────
function buildMockPlan(cmd: string): ActionPlan {
  const lower = cmd.toLowerCase();

  if (lower.includes("scroll down") || lower === "down") {
    return {
      speak: "Scrolling down.",
      actions: [{ type: "SCROLL", direction: "DOWN", amount: 400 }],
      warnings: [],
    };
  }
  if (lower.includes("scroll up") || lower === "up") {
    return {
      speak: "Scrolling up.",
      actions: [{ type: "SCROLL", direction: "UP", amount: 400 }],
      warnings: [],
    };
  }
  if (lower === "next") {
    return {
      speak: "Moving to next actionable element.",
      actions: [{ type: "FOCUS", selector: null, bbox: null, description: "next actionable" }],
      warnings: [],
    };
  }
  if (lower.includes("back")) {
    return {
      speak: "Going back.",
      actions: [{ type: "GO_BACK" }],
      warnings: [],
    };
  }
  if (lower.includes("read")) {
    return {
      speak: "Reading the screen.",
      actions: [{ type: "READ_SCREEN" }],
      warnings: [],
    };
  }
  if (lower.includes("readability") || lower.includes("increase readability")) {
    return {
      speak: "Toggling readability mode.",
      actions: [{ type: "TOGGLE_READABILITY", enabled: true }],
      warnings: [],
    };
  }
  if (lower.includes("login") || lower.includes("find login")) {
    return {
      speak: "Looking for a login element.",
      actions: [
        {
          type: "FOCUS",
          selector: "input[type='email'], input[type='text'], input[name='username'], input[name='email'], #email, #username",
          bbox: null,
          description: "login / email input",
        },
      ],
      warnings: [],
    };
  }

  // Generic fallback
  return {
    speak: `Mock mode: received "${cmd}". Connect a real backend for AI responses.`,
    actions: [],
    warnings: ["Mock mode active – no real action taken."],
  };
}

// ── Quick actions ─────────────────────────────────────
function sendQuickAction(action: QuickAction) {
  chrome.runtime.sendMessage({ type: "QUICK_ACTION", action });

  // Reflect in status
  const labels: Record<QuickAction, string> = {
    NEXT:             "Moving to next element…",
    BACK:             "Going back…",
    FORWARD:          "Going forward…",
    SCROLL_DOWN:      "Scrolling down…",
    SCROLL_UP:        "Scrolling up…",
    READ:             "Reading screen…",
    TOGGLE_READABILITY: "Toggling readability…",
  };
  setStatus(labels[action], "working");
  setTimeout(() => setStatus("Ready — press Space or tap the mic to begin.", "idle"), 1500);
}

function toggleReadability() {
  readabilityOn = !readabilityOn;
  $btnReadabil.setAttribute("aria-pressed", String(readabilityOn));
  chrome.runtime.sendMessage({
    type: "QUICK_ACTION",
    action: "TOGGLE_READABILITY",
  });
  $btnReadabil.setAttribute("aria-pressed", String(readabilityOn));
  setStatus(readabilityOn ? "Readability mode on — larger text and higher contrast." : "Readability mode off.", "idle");
}

// ── TTS via chrome.tts ────────────────────────────────
function speakText(text: string) {
  chrome.tts.speak(text, {
    rate: 1.0,
    onEvent: (event) => {
      if (event.type === "error") console.warn("[AccessPilot] TTS error", event);
    },
  });
}

// ── History list ──────────────────────────────────────
type HistoryStatus = "success" | "error";

function addHistory(command: string, result: string, status: HistoryStatus) {
  const item = document.createElement("li");
  item.className = `ap-history-item ap-history-item--${status}`;

  const cmdSpan = document.createElement("span");
  cmdSpan.className = "ap-history-item__command";
  cmdSpan.textContent = `▸ ${command}`;

  const resSpan = document.createElement("span");
  resSpan.className = "ap-history-item__result";
  resSpan.textContent = result;

  item.appendChild(cmdSpan);
  item.appendChild(resSpan);

  // Prepend so newest is at top
  $historyList.insertBefore(item, $historyList.firstChild);

  // Limit to 20 items
  while ($historyList.children.length > 20) {
    $historyList.removeChild($historyList.lastChild!);
  }
}

function clearHistory() {
  $historyList.innerHTML = "";
  setStatus("Command history cleared.", "idle");
}
