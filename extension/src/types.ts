// =====================================================
// AccessPilot – Shared Types
// Used by background, sidepanel, and contentScript
// =====================================================

/** Every action the AI can request */
export type ActionType =
  | "FOCUS"
  | "CLICK"
  | "TYPE"
  | "SCROLL"
  | "GO_BACK"
  | "GO_FORWARD"
  | "READ_SCREEN"
  | "TOGGLE_READABILITY";

export interface ActionFocus {
  type: "FOCUS";
  selector: string | null;
  bbox: [number, number, number, number] | null; // [x, y, w, h]
  description: string;
}

export interface ActionClick {
  type: "CLICK";
  selector: string | null;
  bbox: [number, number, number, number] | null;
  description: string;
}

export interface ActionType_ {
  type: "TYPE";
  selector: string | null;
  text: string;
}

export interface ActionScroll {
  type: "SCROLL";
  direction: "DOWN" | "UP";
  amount: number; // pixels
}

export interface ActionGoBack    { type: "GO_BACK" }
export interface ActionGoForward { type: "GO_FORWARD" }
export interface ActionReadScreen { type: "READ_SCREEN" }
export interface ActionToggleReadability {
  type: "TOGGLE_READABILITY";
  enabled: boolean;
}

export type Action =
  | ActionFocus
  | ActionClick
  | ActionType_
  | ActionScroll
  | ActionGoBack
  | ActionGoForward
  | ActionReadScreen
  | ActionToggleReadability;

/** The full plan returned by the backend */
export interface ActionPlan {
  speak: string;
  actions: Action[];
  warnings: string[];
}

// ── Messages sent between extension contexts ──────────

export type ExtMessage =
  | { type: "EXECUTE_PLAN";   plan: ActionPlan }
  | { type: "GET_SCREENSHOT" }
  | { type: "SCREENSHOT_RESULT"; dataUrl: string }
  | { type: "QUICK_ACTION";   action: QuickAction }
  | { type: "PLAN_RESULT";    plan: ActionPlan }
  | { type: "ERROR";          message: string }
  | { type: "SPEAK";          text: string };

export type QuickAction =
  | "NEXT"
  | "BACK"
  | "FORWARD"
  | "SCROLL_DOWN"
  | "SCROLL_UP"
  | "READ"
  | "TOGGLE_READABILITY";

// ── Settings stored in chrome.storage.local ───────────
export interface ExtSettings {
  backendUrl: string;    // e.g. "http://localhost:8080"
  mockMode: boolean;     // skip real API call
}

export const DEFAULT_SETTINGS: ExtSettings = {
  backendUrl: "http://localhost:8080",
  mockMode: true,
};
