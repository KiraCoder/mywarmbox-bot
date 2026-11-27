import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "../env";
import type { Settings } from "../settings";
import { bishkekDate } from "../time";
import type { Conversation } from "../types";
import { dynamicSystem, STABLE_SYSTEM } from "./prompt";
import { runTool, TOOLS, type ToolContext } from "./tools";
import { costUsd, type Usage } from "./pricing";

type Msg = Anthropic.Beta.BetaMessageParam;
type Block = Anthropic.Beta.BetaContentBlockParam;

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic()); // reads ANTHROPIC_API_KEY

const MAX_STEPS = 8;
const MAX_HISTORY = 40;

export interface CustomerInput {
  texts: string[];
  images: ({ type: "url"; url: string } | { type: "base64"; data: string; mime: string })[];
}

export interface AgentResult {
  reply: string;
  history: Msg[];
  ctx: ToolContext["events"];
  usage: { model: string; calls: number; costUsd: number } & Usage;
}

/**
 * Run one bot turn: the customer's new messages go in, the reply text comes out.
 * Tools (catalog, delivery, photos, orders, handoff) run inside the loop.
 */
export async function runAgent(opts: {
  conversation: Conversation;
  settings: Settings;
  input: CustomerInput;
  langHint: string | null;
  sendImage: (url: string) => Promise<void>;
}): Promise<AgentResult> {
  const { conversation, settings } = opts;
  const history = (conversation.history ?? []) as Msg[];

  const userContent: Block[] = [
    ...opts.input.images.map((img): Block =>
      img.type === "url"
        ? { type: "image", source: { type: "url", url: img.url } }
        : { type: "image", source: { type: "base64", media_type: img.mime as "image/jpeg", data: img.data } },
    ),
    { type: "text", text: opts.input.texts.filter(Boolean).join("\n") || "(фото без текста)" },
  ];
  const userTurn: Msg = { role: "user", content: userContent };
  // Within this turn we replay every block unchanged (thinking blocks included).
  const turn: Msg[] = [userTurn];

  const system: Anthropic.Beta.BetaTextBlockParam[] = [
    { type: "text", text: STABLE_SYSTEM, cache_control: { type: "ephemeral" } },
    {
      type: "text",
      text: dynamicSystem(settings, {
        channel: conversation.channel,
        customerName: conversation.display_name ?? conversation.username,
        langHint: opts.langHint,
        today: bishkekDate(),
      }),
    },
  ];

  const ctx: ToolContext = { conversation, settings, sendImage: opts.sendImage, events: { orders: [], handedOff: false } };
  const texts: string[] = [];
  // Model by chat language (set in CRM → Настройки бота), unless BOT_MODEL forces one.
  const model = env.botModelOverride ?? (conversation.language === "ky" ? settings.model_ky : settings.model_ru);
  // Server-side refusal fallback exists for Opus 5.5 / Sonnet 5.5, not for Haiku 5.5.
  const fallback = model === "claude-haiku-5-5" ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
  const usage: AgentResult["usage"] = { model, calls: 0, costUsd: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };

  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await anthropic().beta.messages.create({
      model,
      max_tokens: 8000,
      ...fallback,
      output_config: { effort: "medium" },
      system,
      tools: TOOLS,
      messages: [...history, ...turn],
    });

    const u = response.usage;
    const stepUsage: Usage = {
      input: u.input_tokens ?? 0,
      cacheRead: u.cache_read_input_tokens ?? 0,
      cacheWrite: u.cache_creation_input_tokens ?? 0,
      output: u.output_tokens ?? 0,
    };
    usage.calls += 1;
    usage.model = response.model;
    usage.input += stepUsage.input; usage.cacheRead += stepUsage.cacheRead;
    usage.cacheWrite += stepUsage.cacheWrite; usage.output += stepUsage.output;
    usage.costUsd += costUsd(response.model, stepUsage);

    if (response.stop_reason === "refusal") {
      console.warn("[agent] refusal", response.stop_details);
      break;
    }

    turn.push({ role: "assistant", content: response.content as Block[] });
    for (const b of response.content) if (b.type === "text" && b.text.trim()) texts.push(b.text.trim());

    if (response.stop_reason !== "tool_use") break;

    const toolUses = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    const results = await Promise.all(
      toolUses.map(async (tu): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
        try {
          return { type: "tool_result", tool_use_id: tu.id, content: await runTool(tu.name, tu.input, ctx) };
        } catch (e) {
          console.error("[agent] tool failed", tu.name, e);
          return { type: "tool_result", tool_use_id: tu.id, content: `Tool error: ${(e as Error).message}`, is_error: true };
        }
      }),
    );
    turn.push({ role: "user", content: results });
  }

  let reply = texts.join("\n\n");
  if (!reply) {
    reply = conversation.language === "ky"
      ? "Кечиресиз, менеджер азыр сизге жооп берет 🤍"
      : "Извините, менеджер скоро вам ответит 🤍";
  }

  return { reply, history: trimHistory([...history, ...turn.map(sanitize).filter(nonEmpty)]), ctx: ctx.events, usage };
}

/**
 * What we store between turns: text, tool calls and tool results only.
 * Thinking blocks are dropped (they are bound to the exact earlier prompt, which
 * changes when the owner edits settings) and photos become a placeholder
 * (Instagram photo URLs expire).
 */
export function sanitize(m: Msg): Msg {
  if (typeof m.content === "string") return m;
  const content = (m.content as Block[]).flatMap((b): Block[] => {
    switch (b.type) {
      case "text":
        return b.text.trim() ? [{ type: "text", text: b.text }] : [];
      case "tool_use":
        return [{ type: "tool_use", id: b.id, name: b.name, input: b.input }];
      case "tool_result":
        return [{ type: "tool_result", tool_use_id: b.tool_use_id, content: b.content, ...(b.is_error ? { is_error: true } : {}) }];
      case "image":
        return [{ type: "text", text: "[клиент прислал фото]" }];
      default:
        return []; // thinking, fallback markers, etc.
    }
  });
  return { ...m, content } as Msg;
}

const nonEmpty = (m: Msg) => (m.content?.length ?? 0) > 0;

/** Keep the last MAX_HISTORY messages, starting at a plain customer message (never mid tool call). */
export function trimHistory(h: Msg[]): Msg[] {
  if (h.length <= MAX_HISTORY) return h;
  for (let i = h.length - MAX_HISTORY; i < h.length; i++) {
    const m = h[i];
    const isPlainUser = m.role === "user" &&
      (typeof m.content === "string" || !(m.content as Block[]).some((b) => b.type === "tool_result"));
    if (isPlainUser) return h.slice(i);
  }
  return h.slice(-1);
}
