import "server-only";
import crypto from "node:crypto";

/** Verify Meta's X-Hub-Signature-256 header against the raw request body. */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string | undefined): boolean {
  if (!appSecret) return process.env.NODE_ENV !== "production"; // allow local testing without a secret
  if (!header?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const got = header.slice("sha256=".length);
  return got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

/** Split long text into chunks no longer than `max`, preferring paragraph/line breaks. */
export function splitMessage(text: string, max: number): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    let cut = rest.lastIndexOf("\n\n", max);
    if (cut < max * 0.5) cut = rest.lastIndexOf("\n", max);
    if (cut < max * 0.5) cut = rest.lastIndexOf(" ", max);
    if (cut <= 0) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export class MetaApiError extends Error {
  constructor(message: string, public status: number, public code?: number) { super(message); }
}

/**
 * Meta reports how much of the rate limit is used in response headers (percentages):
 *  x-app-usage: {"call_count":12,"total_cputime":3,"total_time":5}
 *  x-business-use-case-usage: {"<id>":[{"type":"instagram","call_count":40,...,"estimated_time_to_regain_access":0}]}
 * Returns the highest percentage found, or null if neither header is present.
 */
export function parseUsagePct(get: (name: string) => string | null): number | null {
  const nums: number[] = [];
  const collect = (o: unknown) => {
    if (!o || typeof o !== "object") return;
    for (const k of ["call_count", "total_cputime", "total_time", "acc_id_util_pct"]) {
      const v = (o as Record<string, unknown>)[k];
      if (typeof v === "number") nums.push(v);
    }
  };
  try { const app = get("x-app-usage"); if (app) collect(JSON.parse(app)); } catch { /* ignore */ }
  try {
    const buc = get("x-business-use-case-usage");
    if (buc) for (const list of Object.values(JSON.parse(buc) as Record<string, unknown[]>)) for (const e of list ?? []) collect(e);
  } catch { /* ignore */ }
  return nums.length ? Math.max(...nums) : null;
}

/** Highest usage % seen in this server instance since the last reset (read by the poller). */
let usagePeak: number | null = null;
export function takeUsagePeak(): number | null {
  const v = usagePeak;
  usagePeak = null;
  return v;
}

export async function metaFetch(url: string, token: string, body?: unknown): Promise<any> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const pct = parseUsagePct((n) => res.headers.get(n));
  if (pct != null) usagePeak = Math.max(usagePeak ?? 0, pct);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.error) {
    const e = json?.error ?? {};
    throw new MetaApiError(`Meta API ${res.status}: ${e.message ?? "unknown error"}`, res.status, e.code);
  }
  return json;
}
