// =====================================================
// AccessPilot – Express Server (Cloud Run compatible)
// Endpoints:
//   GET  /healthz  – liveness probe
//   POST /plan     – generate ActionPlan via Gemini
// =====================================================

import "dotenv/config";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import { generatePlan } from "./gemini";
import type { PlanRequest, PlanResponse } from "./types";

const app  = express();
const PORT = parseInt(process.env.PORT ?? "8080", 10);

// ── Middleware ────────────────────────────────────────
app.use(cors({
  // Allow any origin (Chromium extension or local dev).
  // Tighten in production if desired.
  origin: "*",
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

app.use(express.json({ limit: "10mb" })); // base64 screenshots can be ~500 KB

// ── Request logger (minimal) ─────────────────────────
app.use((req: Request, _res: Response, next: NextFunction) => {
  const ts = new Date().toISOString();
  console.info(`[${ts}] ${req.method} ${req.path}`);
  next();
});

// ── Health check ──────────────────────────────────────
app.get("/healthz", (_req: Request, res: Response) => {
  res.json({ status: "ok", service: "AccessPilot", version: "0.1.0" });
});

// ── /plan endpoint ────────────────────────────────────
/**
 * POST /plan
 * Body: PlanRequest { commandText, screenshotBase64, url, candidates? }
 * Returns: ActionPlan
 *
 * Example curl:
 *   curl -X POST http://localhost:8080/plan \
 *     -H "Content-Type: application/json" \
 *     -d '{"commandText":"scroll down","screenshotBase64":"","url":"https://example.com"}'
 */
app.post("/plan", async (req: Request, res: Response) => {
  const body = req.body as Partial<PlanRequest>;

  // Validate required fields
  if (!body.commandText || typeof body.commandText !== "string") {
    res.status(400).json({
      error: "Missing or invalid field: commandText (string required)",
    });
    return;
  }

  const planReq: PlanRequest = {
    commandText:      body.commandText.trim().slice(0, 500),
    screenshotBase64: body.screenshotBase64 ?? "",
    url:              body.url ?? "",
    candidates:       body.candidates,
  };

  try {
    const plan: PlanResponse = await generatePlan(planReq);
    res.json(plan);
  } catch (err: unknown) {
    console.error("[AccessPilot] /plan error:", err);
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({
      speak:    "An error occurred. Please try again.",
      actions:  [],
      warnings: [`Server error: ${message}`],
    });
  }
});

// ── 404 catch-all ─────────────────────────────────────
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "Not found" });
});

// ── Start ─────────────────────────────────────────────
app.listen(PORT, () => {
  const mode = process.env.GEMINI_API_KEY ? "LIVE (Gemini)" : "MOCK (no API key)";
  console.info(`✅  AccessPilot server running on port ${PORT} – mode: ${mode}`);
  console.info(`   Health: http://localhost:${PORT}/healthz`);
  console.info(`   Plan:   POST http://localhost:${PORT}/plan`);
});
