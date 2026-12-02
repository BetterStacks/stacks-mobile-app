export const UPGRADE_URL = "https://app.betterstacks.com/upgrade?plan=be_productive_yearly&utm_source=mobile";
export const AI_SETTINGS_URL = "https://app.betterstacks.com/settings/ai";

/** An AI request failure with a message that can be shown to the user as-is. */
export class AIUserFacingError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "AIUserFacingError";
  }
}

const UNSUPPORTED_PROVIDER = /provider/i;

/** Maps a failed AI response to a message the user can act on, or null for a generic error. */
export function userFacingAIMessage(status: number, bodyText: string): string | null {
  let code = "";
  try {
    code = String(JSON.parse(bodyText)?.error ?? "");
  } catch {
    // not JSON
  }
  if (status === 402 || code === "byok_required" || code === "ask_limit_reached") {
    return `Stacks AI is part of Be Productive. Add your own AI key at ${AI_SETTINGS_URL}, or upgrade: ${UPGRADE_URL}`;
  }
  if (status === 401) return "Your Stacks sign-in has expired. Sign out and sign in again.";
  if (status === 429) return "Too many requests right now. Wait a minute and try again.";
  if (status === 400 && UNSUPPORTED_PROVIDER.test(bodyText)) {
    return `The app supports OpenAI, Anthropic and Gemini keys. Pick one of those at ${AI_SETTINGS_URL}.`;
  }
  return null;
}

export function aiErrorFor(status: number, bodyText: string): Error {
  const message = userFacingAIMessage(status, bodyText);
  return message ? new AIUserFacingError(message, status) : new Error(`HTTP ${status}: ${bodyText}`);
}

export const GENERIC_AI_ERROR = "Sorry, I encountered an error. Please try again.";

export function chatErrorText(error: unknown): string {
  return error instanceof AIUserFacingError ? error.message : GENERIC_AI_ERROR;
}
