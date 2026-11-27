import "server-only";
import { getSettings } from "./settings";
import { isOutsideWindow, waSendTemplate, waSendText } from "./channels/whatsapp";

/**
 * Send a message to the owner's personal WhatsApp from the business number.
 * Free-form text works only within 24h of the owner's last message to the business
 * number; otherwise we fall back to the approved alert template (if configured).
 * Tip: writing anything (e.g. "отчет") to the business number reopens the window.
 */
export async function notifyOwner(text: string): Promise<boolean> {
  const s = await getSettings();
  if (!s.owner_whatsapp) {
    console.warn("[notify] owner_whatsapp is not set; skipping:", text.slice(0, 80));
    return false;
  }
  try {
    await waSendText(s.owner_whatsapp, text);
    return true;
  } catch (e) {
    if (isOutsideWindow(e) && s.wa_template_alert) {
      try {
        await waSendTemplate(s.owner_whatsapp, s.wa_template_alert, s.wa_template_lang || "ru", text);
        return true;
      } catch (e2) {
        console.error("[notify] template failed", e2);
        return false;
      }
    }
    console.error("[notify] failed", e);
    return false;
  }
}
