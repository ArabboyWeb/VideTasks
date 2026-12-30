import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const ALLOWED_MODELS = new Set<string>([
  "nvidia/nemotron-3-super-120b-a12b:free",
  "stepfun/step-3.5-flash:free",
  "z-ai/glm-4.5-air:free",
]);

const DEFAULT_MODEL = "nvidia/nemotron-3-super-120b-a12b:free";
const ALLOWED_ROLES = new Set(["system", "user", "assistant"]);
const MAX_MESSAGES = 30;
const MAX_MESSAGE_CHARS = 12_000;
const MAX_TOTAL_CHARS = 40_000;
const MAX_TOKENS_LIMIT = 1_500;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type RateEntry = {
  count: number;
  resetAt: number;
};

declare global {
  var __videTasksChatRateMap: Map<string, RateEntry> | undefined;
}

const rateMap =
  globalThis.__videTasksChatRateMap ??
  (globalThis.__videTasksChatRateMap = new Map<string, RateEntry>());

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  // Opportunistic cleanup so memory stays bounded.
  if (rateMap.size > 1000) {
    for (const [key, entry] of rateMap.entries()) {
      if (entry.resetAt <= now) rateMap.delete(key);
    }
  }

  const existing = rateMap.get(ip);
  if (!existing || existing.resetAt <= now) {
    rateMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }

  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return true;
  }

  existing.count += 1;
  return false;
}

function isSameOriginAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const host = req.headers.get("host");
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function sanitizeMessages(input: unknown): ChatMessage[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_MESSAGES) {
    return null;
  }

  let totalChars = 0;
  const clean: ChatMessage[] = [];

  for (const item of input) {
    if (!item || typeof item !== "object") return null;
    const role = String((item as Record<string, unknown>).role || "");
    const content = (item as Record<string, unknown>).content;

    if (!ALLOWED_ROLES.has(role) || typeof content !== "string") {
      return null;
    }

    const trimmed = content.slice(0, MAX_MESSAGE_CHARS);
    totalChars += trimmed.length;
    if (totalChars > MAX_TOTAL_CHARS) {
      return null;
    }

    clean.push({ role: role as ChatMessage["role"], content: trimmed });
  }

  return clean;
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export async function POST(req: Request) {
  if (!isSameOriginAllowed(req)) {
    return NextResponse.json({ error: "Cross-origin request denied." }, { status: 403 });
  }

  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a minute and try again." },
      { status: 429 },
    );
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "AI provider is not configured on the server." },
      { status: 503 },
    );
  }

  let rawBody: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }
    rawBody = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const messages = sanitizeMessages(rawBody.messages);
  if (!messages) {
    return NextResponse.json(
      { error: "Invalid `messages`. Provide 1-30 valid chat messages within size limits." },
      { status: 400 },
    );
  }

  const requestedModel = typeof rawBody.model === "string" ? rawBody.model.trim() : DEFAULT_MODEL;
  const model = ALLOWED_MODELS.has(requestedModel) ? requestedModel : DEFAULT_MODEL;
  const stream = Boolean(rawBody.stream);
  const temperature = clampNumber(rawBody.temperature, 0.6, 0, 1.2);
  const maxTokens = Math.round(clampNumber(rawBody.max_tokens, 1024, 64, MAX_TOKENS_LIMIT));

  const safePayload = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
    stream,
  };

  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(process.env.OPENROUTER_SITE_URL
          ? { "HTTP-Referer": process.env.OPENROUTER_SITE_URL }
          : {}),
        ...(process.env.OPENROUTER_SITE_NAME
          ? { "X-Title": process.env.OPENROUTER_SITE_NAME }
          : {}),
      },
      body: JSON.stringify(safePayload),
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: "AI provider request failed." },
        { status: response.status >= 500 ? 502 : response.status },
      );
    }

    if (stream) {
      return new Response(response.body, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
        },
      });
    }

    const data = await response.json();
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[/api/chat] Request error:", err);
    return NextResponse.json(
      { error: "Failed to reach AI provider." },
      { status: 502 },
    );
  }
}
