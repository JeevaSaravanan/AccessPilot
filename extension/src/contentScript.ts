// =====================================================
// AccessPilot – Content Script
// Injected into every page at document_idle.
//
// Responsibilities:
//   • Listen for EXECUTE_PLAN and QUICK_ACTION messages
//   • Manage focus-ring overlay
//   • Manage readability overlay
//   • Execute ActionPlan actions on the DOM
//   • "Next actionable" keyboard-navigation mode
// =====================================================

import type {
  Action,
  ActionPlan,
  ExtMessage,
  QuickAction,
} from "./types";

// ── Constants ─────────────────────────────────────────
const RING_ID        = "ap-focus-ring";
const READABIL_ID    = "ap-readability-overlay";
const OVERLAY_CSS_ID = "ap-styles";

const ACTIONABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[role='button']:not([aria-disabled='true'])",
  "[role='link']",
  "[role='menuitem']",
  "[role='option']",
  "[role='tab']",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

// ── State ─────────────────────────────────────────────
let actionableList: Element[] = [];
let actionableIndex = -1;
let readabilityEnabled = false;

// ── Boot ──────────────────────────────────────────────
injectStyles();
createFocusRing();

// ── Message listener ──────────────────────────────────
chrome.runtime.onMessage.addListener(
  (message: ExtMessage, _sender, sendResponse) => {
    try {
      switch (message.type) {
        case "EXECUTE_PLAN":
          executePlan(message.plan);
          break;

        case "QUICK_ACTION":
          handleQuickAction(message.action);
          break;
      }
    } catch (err) {
      console.error("[AccessPilot] Content script error:", err);
    }
    sendResponse({}); // keep channel happy
  }
);

// ── Plan executor ─────────────────────────────────────
function executePlan(plan: ActionPlan) {
  // Log warnings if any
  if (plan.warnings?.length) {
    plan.warnings.forEach((w) => console.warn("[AccessPilot] Warning:", w));
  }

  // Run each action sequentially with small delays so scroll/focus animations settle
  let delay = 0;
  for (const action of plan.actions) {
    setTimeout(() => executeAction(action), delay);
    delay += 300;
  }
}

function executeAction(action: Action) {
  switch (action.type) {
    case "FOCUS":        doFocus(action.selector, action.bbox);     break;
    case "CLICK":        doClick(action.selector, action.bbox);     break;
    case "TYPE":         doType(action.selector, action.text);      break;
    case "SCROLL":       doScroll(action.direction, action.amount); break;
    case "GO_BACK":      window.history.back();                     break;
    case "GO_FORWARD":   window.history.forward();                  break;
    case "READ_SCREEN":  doReadScreen();                            break;
    case "TOGGLE_READABILITY":
      setReadability(action.enabled);
      break;
  }
}

// ── Quick actions (from panel buttons) ────────────────
function handleQuickAction(action: QuickAction) {
  switch (action) {
    case "NEXT":              focusNext();                            break;
    case "BACK":              window.history.back();                  break;
    case "FORWARD":           window.history.forward();               break;
    case "SCROLL_DOWN":       doScroll("DOWN", 400);                  break;
    case "SCROLL_UP":         doScroll("UP", 400);                    break;
    case "READ":              doReadScreen();                         break;
    case "TOGGLE_READABILITY": setReadability(!readabilityEnabled);   break;
  }
}

// ── FOCUS action ──────────────────────────────────────
function doFocus(selector: string | null, bbox: [number, number, number, number] | null) {
  let el = resolveElement(selector, bbox);

  // If selector is the special "next actionable" signal (null selector, null bbox)
  if (!el) {
    focusNext();
    return;
  }

  el.scrollIntoView({ behavior: "smooth", block: "center" });
  if (supportsHtmlFocus(el)) el.focus({ preventScroll: true });
  moveFocusRing(el as HTMLElement);
}

// ── CLICK action ──────────────────────────────────────
function doClick(selector: string | null, bbox: [number, number, number, number] | null) {
  const el = resolveElement(selector, bbox);
  if (!el) {
    console.warn("[AccessPilot] CLICK: element not found", { selector, bbox });
    return;
  }
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  moveFocusRing(el as HTMLElement);
  setTimeout(() => {
    if (supportsHtmlFocus(el)) el.focus();
    (el as HTMLElement).click();
  }, 200);
}

// ── TYPE action ───────────────────────────────────────
function doType(selector: string | null, text: string) {
  const el = resolveElement(selector, null);
  if (!el || !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
    console.warn("[AccessPilot] TYPE: input not found", { selector });
    return;
  }
  el.focus();
  moveFocusRing(el);

  // Use native setter to trigger React/Vue reactivity
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, "value"
  )?.set;
  if (nativeInputValueSetter) {
    nativeInputValueSetter.call(el, text);
  } else {
    el.value = text;
  }
  el.dispatchEvent(new Event("input",  { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

// ── SCROLL action ─────────────────────────────────────
function doScroll(direction: "DOWN" | "UP", amount: number) {
  window.scrollBy({
    top:      direction === "DOWN" ? amount : -amount,
    behavior: prefersReducedMotion() ? "auto" : "smooth",
  });
}

// ── READ_SCREEN action ────────────────────────────────
function doReadScreen() {
  // Collect visible text from main content areas
  const selectors = ["main", "article", "[role='main']", "body"];
  let textContent = "";

  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el) {
      textContent = (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
      break;
    }
  }

  if (!textContent) textContent = "Page content could not be read.";

  // Send back to background for TTS
  chrome.runtime.sendMessage({ type: "SPEAK", text: textContent });
}

// ── "Next actionable" keyboard navigation ─────────────
function focusNext() {
  refreshActionableList();
  if (actionableList.length === 0) return;

  actionableIndex = (actionableIndex + 1) % actionableList.length;
  const el = actionableList[actionableIndex] as HTMLElement;

  el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
  el.focus({ preventScroll: true });
  moveFocusRing(el);

  // Announce element to screen reader
  const label = getAriaLabel(el);
  chrome.runtime.sendMessage({ type: "SPEAK", text: label });
}

function refreshActionableList() {
  const all = Array.from(document.querySelectorAll<HTMLElement>(ACTIONABLE_SELECTOR));

  // Filter: must be visible and within viewport or a little below
  actionableList = all.filter((el) => {
    if (!isVisible(el)) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });

  // Sort top → bottom, then left → right
  actionableList.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    if (Math.abs(ra.top - rb.top) > 5) return ra.top - rb.top;
    return ra.left - rb.left;
  });
}

// ── Focus ring overlay ────────────────────────────────
function createFocusRing() {
  if (document.getElementById(RING_ID)) return;

  const ring = document.createElement("div");
  ring.id = RING_ID;
  ring.setAttribute("aria-hidden", "true");
  ring.style.cssText = [
    "position: fixed",
    "pointer-events: none",
    "z-index: 2147483647",
    "border: 3px solid #7c6af7",
    "border-radius: 6px",
    "box-shadow: 0 0 0 3px rgba(124,106,247,0.35), 0 0 12px rgba(124,106,247,0.5)",
    "transition: all 0.15s ease",
    "display: none",
  ].join("; ");

  document.documentElement.appendChild(ring);
}

function moveFocusRing(el: HTMLElement) {
  const ring = document.getElementById(RING_ID);
  if (!ring) { createFocusRing(); return moveFocusRing(el); }

  const rect = el.getBoundingClientRect();
  if (!rect.width && !rect.height) { ring.style.display = "none"; return; }

  const pad = 4;
  ring.style.display = "block";
  ring.style.left    = `${rect.left   - pad}px`;
  ring.style.top     = `${rect.top    - pad}px`;
  ring.style.width   = `${rect.width  + pad * 2}px`;
  ring.style.height  = `${rect.height + pad * 2}px`;

  // Auto-hide after 4 s of no activity
  clearTimeout((ring as any)._hideTimer);
  (ring as any)._hideTimer = setTimeout(() => {
    ring.style.display = "none";
  }, 4000);
}

// ── Readability overlay ───────────────────────────────
function setReadability(enabled: boolean) {
  readabilityEnabled = enabled;

  let overlay = document.getElementById(READABIL_ID);

  if (!enabled) {
    overlay?.remove();
    return;
  }

  if (!overlay) {
    overlay = document.createElement("style");
    overlay.id = READABIL_ID;
    document.head.appendChild(overlay);
  }

  // Only apply if user hasn't set prefers-reduced-motion
  const reducedMotionRule = prefersReducedMotion()
    ? "* { animation: none !important; transition: none !important; }"
    : "";

  overlay.textContent = `
    /* AccessPilot Readability Mode */
    body, p, li, td, th, span, div, a, label, h1, h2, h3, h4, h5, h6 {
      font-size: max(1.15em, 18px) !important;
      line-height: 1.75 !important;
      letter-spacing: 0.03em !important;
    }
    body {
      background: #1a1a1a !important;
      color: #f0f0f0 !important;
    }
    a { color: #9a8dff !important; }
    img { opacity: 0.85 !important; }
    ${reducedMotionRule}
  `;
}

// ── Injected global a11y styles ───────────────────────
function injectStyles() {
  if (document.getElementById(OVERLAY_CSS_ID)) return;

  const style = document.createElement("style");
  style.id = OVERLAY_CSS_ID;
  style.textContent = `
    /* AccessPilot: ensure native focus stays visible on focused elements */
    [data-ap-focused]:focus {
      outline: 3px solid #7c6af7 !important;
      outline-offset: 2px !important;
    }
  `;
  document.head.appendChild(style);
}

// ── Utilities ─────────────────────────────────────────

/**
 * Resolve an element by CSS selector or bounding-box fallback.
 * Returns the best matching visible element.
 */
function resolveElement(
  selector: string | null,
  bbox: [number, number, number, number] | null
): Element | null {
  // Try each selector in a comma-list until one matches
  if (selector) {
    const parts = selector.split(",").map((s) => s.trim());
    for (const part of parts) {
      try {
        const el = document.querySelector(part);
        if (el && isVisible(el as HTMLElement)) return el;
      } catch {
        // Invalid selector – skip
      }
    }
  }

  // Fallback: find element at bbox center
  if (bbox) {
    const [x, y, w, h] = bbox;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const el = document.elementFromPoint(cx, cy);
    if (el) return el;
  }

  return null;
}

function isVisible(el: HTMLElement): boolean {
  if (el.offsetParent === null && el.tagName !== "BODY") return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
  return true;
}

function supportsHtmlFocus(el: Element): el is HTMLElement {
  return typeof (el as HTMLElement).focus === "function";
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getAriaLabel(el: HTMLElement): string {
  // Priority: aria-label > aria-labelledby > alt > placeholder > textContent > tagName
  if (el.getAttribute("aria-label")) return el.getAttribute("aria-label")!;

  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy) {
    const labelEl = document.getElementById(labelledBy);
    if (labelEl?.textContent) return labelEl.textContent.trim();
  }

  if (el instanceof HTMLImageElement && el.alt) return el.alt;
  if ((el as HTMLInputElement).placeholder) return (el as HTMLInputElement).placeholder;
  if (el.textContent?.trim()) return el.textContent.trim().slice(0, 80);

  return el.tagName.toLowerCase();
}
