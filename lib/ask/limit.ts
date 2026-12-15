/**
 * The free-ask limit and the chat's errors, as the web app has them (dashboard lib/v2/askLimit.ts,
 * lib/v2/planBanner.ts, lib/v2/askChat.ts parseAskErrorDetail).
 *
 * The limit: free plans get `asks_limit` asks per UTC month; trials and paid plans have no limit
 * (asks_limit null). The server counts every ask itself (record_ask) and answers 402
 * { error: 'ask_limit_reached', limit } once they are used; the count shown before that comes from
 * GraphQL user { asks_used_this_month asks_limit asks_remaining }.
 *
 * Pure, unit-tested in lib/__tests__/askLimit.test.ts.
 */

export const FREE_ASKS_PER_MONTH = 20;
/** The card shows from here down (the web's plan banner: 5 or fewer asks left). */
export const ASKS_LOW = 5;
/** The paid plan with no limit (the web's limit copy). */
export const UNLIMITED_PLAN = 'Be Productive';

export type AskUsage = {
	asks_used_this_month?: number | null;
	asks_limit?: number | null;
	asks_remaining?: number | null;
	plan_tier?: string | null;
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The day the free asks start again: the 1st of the next UTC month, "January 1". */
export function resetDay(now: Date = new Date()): string {
	return `${MONTHS[(now.getUTCMonth() + 1) % 12]} 1`;
}

const int = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : null);

/** Asks left this month on a free plan; null when there is no limit (trial, paid) or it can't be read. */
export function asksLeft(u: AskUsage | null | undefined): {left: number; limit: number} | null {
	const limit = int(u?.asks_limit);
	if (!u || !limit) return null;
	const remaining = int(u.asks_remaining);
	const used = int(u.asks_used_this_month);
	const left = remaining ?? (used !== null ? Math.max(0, limit - used) : null);
	return left === null ? null : {left: Math.min(left, limit), limit};
}

export type LimitCard = {title: string; body: string; /** link to the plan with no limit, where the app may show it */ showPlan: boolean};

/**
 * The card above the input: shown on a free plan with ASKS_LOW or fewer asks left, and at the
 * limit (also when the server's 402 said so before the count was read). null otherwise.
 * `body` ends with the plan's name when showPlan: the screen makes that the link.
 */
export function limitCard(
	usage: AskUsage | null | undefined,
	opts: {
		now?: Date;
		reachedLimit?: number | null;
		canBuy?: boolean;
		/**
		 * the user is on the free plan (no trial running, not paying, not lifetime): the count only
		 * shows then, as on the web. The route's 402 shows whatever this says.
		 */
		metered?: boolean;
	} = {},
): LimitCard | null {
	const now = opts.now ?? new Date();
	const canBuy = opts.canBuy ?? false;
	const counted = opts.metered === false ? null : asksLeft(usage);
	const reached = typeof opts.reachedLimit === 'number' && opts.reachedLimit > 0 ? opts.reachedLimit : null;
	if (reached !== null || counted?.left === 0) {
		const limit = reached ?? counted?.limit ?? FREE_ASKS_PER_MONTH;
		return {
			title: `You've used your ${limit} free asks this month`,
			body: `They start again on ${resetDay(now)}.${canBuy ? ` ${UNLIMITED_PLAN} has no limit.` : ''}`,
			showPlan: canBuy,
		};
	}
	if (!counted || counted.left > ASKS_LOW) return null;
	return {
		title: `${counted.left} of your ${counted.limit} free asks left this month`,
		body: `They start again on ${resetDay(now)}.${canBuy ? ` ${UNLIMITED_PLAN} has no limit.` : ''}`,
		showPlan: canBuy,
	};
}

export type AskErrorKind =
	| 'ask_limit'
	| 'image_trial'
	| 'byok'
	| 'key_invalid'
	| 'model_unavailable'
	| 'rate_limited'
	| 'not_allowed'
	| 'forbidden'
	| 'auth'
	| 'image_key'
	| 'image_refused'
	| 'image_timeout'
	| 'image_unavailable'
	| 'image_failed'
	| 'network'
	| 'generic';

export type AskError = {kind: AskErrorKind; provider?: string; limit?: number};

/** The route's error body or the stream's error text (JSON { error, provider?, limit? }) as a kind. */
export function parseAskError(message: string | null | undefined): AskError {
	const raw = (message ?? '').trim();
	let code = '';
	let provider: string | undefined;
	let limit: number | undefined;
	try {
		const body = JSON.parse(raw) as {error?: unknown; provider?: unknown; limit?: unknown};
		code = typeof body?.error === 'string' ? body.error : '';
		if (typeof body?.provider === 'string' && /^[a-z]{1,20}$/.test(body.provider) && body.provider !== 'stacks') provider = body.provider;
		if (typeof body?.limit === 'number' && Number.isInteger(body.limit) && body.limit > 0) limit = body.limit;
	} catch {
		code = raw;
	}
	const c = code.toLowerCase();
	if (c === 'ask_limit_reached') return limit ? {kind: 'ask_limit', limit} : {kind: 'ask_limit'};
	if (c === 'image_trial') return {kind: 'image_trial'};
	if (c === 'network') return {kind: 'network'};
	const kind: AskErrorKind =
		c === 'key_invalid' ? 'key_invalid'
		: c === 'image_key_required' ? 'image_key'
		: c === 'image_refused' ? 'image_refused'
		: c === 'image_timeout' ? 'image_timeout'
		: c === 'image_unavailable' ? 'image_unavailable'
		: c === 'image_failed' ? 'image_failed'
		: c === 'model_unavailable' ? 'model_unavailable'
		: c === 'rate_limited' ? 'rate_limited'
		: c === 'model_not_allowed' ? 'not_allowed'
		: c === 'byok_required' || c.includes('api key') ? 'byok'
		: c === 'forbidden' || c === 'not_enabled' || c.includes('not enabled') ? 'forbidden'
		: c === 'unauthorized' || c.includes('invalid token') || c.includes('missing x-authorization') ? 'auth'
		: 'generic';
	return provider ? {kind, provider} : {kind};
}

const PROVIDERS: Record<string, string> = {openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Gemini', google: 'Google', groq: 'Groq', mistral: 'Mistral', deepseek: 'DeepSeek', xai: 'xAI', perplexity: 'Perplexity'};
const providerName = (p?: string) => (p ? PROVIDERS[p] ?? p.charAt(0).toUpperCase() + p.slice(1) : '');

export type ErrorCopy = {
	text: string;
	/** what the error offers: Retry, the AI keys settings on the web, or nothing (the limit card says it) */
	action: 'retry' | 'settings' | 'none';
};

/** What the chat says for an error. */
export function errorCopy(e: AskError): ErrorCopy {
	const name = providerName(e.provider);
	switch (e.kind) {
		case 'ask_limit':
			return {text: '', action: 'none'};
		case 'byok':
			return {text: 'Asking runs on your own AI key on your plan. Add one in Settings → AI keys on the web, then retry.', action: 'settings'};
		case 'key_invalid':
			return {text: `Your ${name || 'AI'} key didn't work. Check it in Settings → AI keys on the web, then retry.`, action: 'settings'};
		case 'image_key':
			return {text: 'Images run on your own OpenAI key on your plan. Add one in Settings → AI keys on the web, then retry.', action: 'settings'};
		case 'image_trial':
			return {text: `Images are part of ${UNLIMITED_PLAN}. You can also add an OpenAI key in Settings → AI keys on the web.`, action: 'settings'};
		case 'rate_limited':
			return {text: `${name || 'The AI provider'} is busy right now. Try again in a minute.`, action: 'retry'};
		case 'model_unavailable':
		case 'not_allowed':
			return {text: "That model isn't available right now. Try again.", action: 'retry'};
		case 'forbidden':
			return {text: "Ask isn't available on this account.", action: 'none'};
		case 'auth':
			return {text: 'Your session ended. Sign out and back in, then try again.', action: 'none'};
		case 'image_refused':
			return {text: "The image model wouldn't make that one. Try different words.", action: 'retry'};
		case 'image_timeout':
			return {text: 'The image took too long. Try again.', action: 'retry'};
		case 'image_unavailable':
		case 'image_failed':
			return {text: "The image couldn't be made. Try again.", action: 'retry'};
		case 'network':
			return {text: "Couldn't reach Stacks. Check your connection and try again.", action: 'retry'};
		default:
			return {text: "Something went wrong with this answer. Try again.", action: 'retry'};
	}
}
