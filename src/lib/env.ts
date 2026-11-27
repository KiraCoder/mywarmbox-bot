import "server-only";

/** Read an env var; throw a clear error if a required one is missing. */
function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name} (see .env.example)`);
  return v;
}
const opt = (name: string) => process.env[name] || undefined;

export const env = {
  get supabaseUrl() { return req("SUPABASE_URL"); },
  get supabaseServiceKey() { return req("SUPABASE_SERVICE_ROLE_KEY"); },
  get adminPassword() { return req("ADMIN_PASSWORD"); },
  get sessionSecret() { return req("SESSION_SECRET"); },
  get cronSecret() { return opt("CRON_SECRET"); },
  get appUrl() { return (opt("APP_URL") ?? "").replace(/\/$/, ""); },

  /** Optional: force one model for every chat (otherwise chosen per language in CRM settings). */
  get botModelOverride() { return opt("BOT_MODEL"); },

  graphVersion: process.env.META_GRAPH_VERSION || "v24.0",
  get metaVerifyToken() { return req("META_VERIFY_TOKEN"); },

  // Instagram API with Instagram Login
  get igAccessToken() { return opt("IG_ACCESS_TOKEN"); },
  get igAppSecret() { return opt("IG_APP_SECRET"); },

  // WhatsApp Cloud API
  get waToken() { return opt("WA_ACCESS_TOKEN"); },
  get waPhoneNumberId() { return opt("WA_PHONE_NUMBER_ID"); },
  get waAppSecret() { return opt("WA_APP_SECRET"); },
};
