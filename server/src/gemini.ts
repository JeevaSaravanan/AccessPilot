// =====================================================
// AccessPilot – Gemini Service
// Uses @google/genai SDK (Gemini 1.5 Flash multimodal)
// Falls back to mock mode when GEMINI_API_KEY is absent.
// =====================================================

import { GoogleGenAI, Part } from "@google/genai";
import { SYSTEM_PROMPT } from "./prompt";
import type { ActionPlan, PlanRequest } from "./types";

// Lazy-init the SDK so server starts even without an API key (mock mode)
let ai: GoogleGenAI | null = null;

function getAI(): GoogleGenAI {
  if (!ai) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
    ai = new GoogleGenAI({ apiKey });
  }
  return ai;
}

const MODEL = process.env.GEMINI_MODEL ?? "gemini-1.5-flash";

// ── Main function ─────────────────────────────────────
export async function generatePlan(req: PlanRequest): Promise<ActionPlan> {
  // Mock mode: no API key → return canned responses
  if (!process.env.GEMINI_API_KEY) {
    console.info("[AccessPilot] GEMINI_API_KEY not set – using mock responses.");
    return mockPlan(req.commandText);
  }

  const client = getAI();

  // Build multimodal parts
  const parts: Part[] = [];

  // System context as first user turn (Gemini 1.5 uses system_instruction)
  // Screenshot (if provided)
  if (req.screenshotBase64) {
    parts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: req.screenshotBase64,
      },
    });
  }

  // The voice command
  parts.push({
    text: `Current URL: ${req.url || "unknown"}\nVoice command: "${req.commandText}"`,
  });

  const response = await client.models.generateContent({
    model: MODEL,
    config: {
      systemInstruction: SYSTEM_PROMPT,
      temperature: 0.2,        // low temperature = deterministic JSON
      maxOutputTokens: 1024,
    },
    contents: [{ role: "user", parts }],
  });

  const raw = response.text ?? "";
  return parseActionPlan(raw);
}

// ── JSON parser with graceful fallback ───────────────
function parseActionPlan(raw: string): ActionPlan {
  // Strip any accidental markdown fences
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i,     "")
    .replace(/\s*```\s*$/,   "")
    .trim();

  try {
    const plan = JSON.parse(cleaned) as ActionPlan;
    // Basic validation
    if (!Array.isArray(plan.actions)) plan.actions = [];
    if (typeof plan.speak !== "string") plan.speak = "Done.";
    if (!Array.isArray(plan.warnings)) plan.warnings = [];
    return plan;
  } catch (err) {
    console.error("[AccessPilot] Failed to parse Gemini response:", cleaned);
    return {
      speak: "I'm sorry, I couldn't understand. Please try again.",
      actions: [],
      warnings: [`Parse error: ${String(err)}`, `Raw: ${cleaned.slice(0, 200)}`],
    };
  }
}

// ── Mock responses (no API key required) ─────────────
function mockPlan(cmd: string): ActionPlan {
  const lower = cmd.toLowerCase().trim();

  const scroll = (dir: "DOWN" | "UP"): ActionPlan => ({
    speak: `Scrolling ${dir.toLowerCase()}.`,
    actions: [{ type: "SCROLL", direction: dir, amount: 400 }],
    warnings: ["Mock mode – Gemini not called."],
  });

  if (lower.includes("scroll down") || lower === "down")  return scroll("DOWN");
  if (lower.includes("scroll up")   || lower === "up")    return scroll("UP");

  if (lower === "next" || lower.includes("next item")) return {
    speak: "Moving to the next actionable element.",
    actions: [{ type: "FOCUS", selector: null, bbox: null, description: "next actionable" }],
    warnings: ["Mock mode."],
  };

  if (lower.includes("back")) return {
    speak: "Going back.",
    actions: [{ type: "GO_BACK" }],
    warnings: ["Mock mode."],
  };

  if (lower.includes("read")) return {
    speak: "Reading the screen.",
    actions: [{ type: "READ_SCREEN" }],
    warnings: ["Mock mode."],
  };

  if (lower.includes("readability") || lower.includes("bigger")) return {
    speak: "Turning on readability mode.",
    actions: [{ type: "TOGGLE_READABILITY", enabled: true }],
    warnings: ["Mock mode."],
  };

  if (lower.includes("login") || lower.includes("find login")) return {
    speak: "Focusing the login input.",
    actions: [{
      type: "FOCUS",
      selector: "input[type='email'], input[type='text'], input[name='email'], input[name='username'], #email, #username",
      bbox: null,
      description: "login input",
    }],
    warnings: ["Mock mode."],
  };

  return {
    speak: `Received: "${cmd}". Add your GEMINI_API_KEY for AI responses.`,
    actions: [],
    warnings: ["Mock mode – unknown command."],
  };
}
