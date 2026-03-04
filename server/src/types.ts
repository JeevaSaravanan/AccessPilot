// =====================================================
// AccessPilot Server – Shared Types
// Must mirror the ActionPlan schema used by extension
// =====================================================

export type ActionType =
  | "FOCUS" | "CLICK" | "TYPE" | "SCROLL"
  | "GO_BACK" | "GO_FORWARD" | "READ_SCREEN" | "TOGGLE_READABILITY";

export interface ActionFocus {
  type: "FOCUS";
  selector: string | null;
  bbox: [number, number, number, number] | null;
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
  amount: number;
}

export interface ActionGoBack     { type: "GO_BACK" }
export interface ActionGoForward  { type: "GO_FORWARD" }
export interface ActionReadScreen { type: "READ_SCREEN" }

export interface ActionToggleReadability {
  type: "TOGGLE_READABILITY";
  enabled: boolean;
}

export type Action =
  | ActionFocus | ActionClick | ActionType_ | ActionScroll
  | ActionGoBack | ActionGoForward | ActionReadScreen | ActionToggleReadability;

export interface ActionPlan {
  speak: string;
  actions: Action[];
  warnings: string[];
}

// ── HTTP request/response shapes ──────────────────────
export interface PlanRequest {
  commandText:      string;
  screenshotBase64: string;   // JPEG base64, may be empty in mock mode
  url:              string;
  candidates?:      string[]; // optional pre-fetched element labels
}

export interface PlanResponse extends ActionPlan {}
