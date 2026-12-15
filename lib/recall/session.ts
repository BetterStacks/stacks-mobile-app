/**
 * Recall sessions (decisions/0019), pure so they can be tested (lib/__tests__/recall.test.ts).
 *
 * The backend's recall_session picks the cards and says why; until it is deployed the app falls
 * back to today's recall_links (random saves), every card a "wildcard" from your library, and
 * sends no feedback. No Apollo or React Native imports here.
 */

export type RecallReason = 'loved' | 'related' | 'on_this_day' | 'wildcard';

export type RecallMode = 'session' | 'fallback';

export type RecallCard<L extends {id: string} = {id: string}> = {
	reason: RecallReason;
	reasonText: string;
	link: L;
};

export const FALLBACK_REASON: RecallReason = 'wildcard';
export const FALLBACK_REASON_TEXT = 'From your library';

const DEFAULT_REASON_TEXT: Record<RecallReason, string> = {
	loved: 'You loved this',
	related: "Related to what you've been saving",
	on_this_day: 'Saved on this day',
	wildcard: FALLBACK_REASON_TEXT,
};

const REASON_MAX = 90;

export function normalizeReason(reason: string | null | undefined): RecallReason {
	switch (reason) {
		case 'loved':
		case 'related':
		case 'on_this_day':
		case 'wildcard':
			return reason;
		default:
			return 'wildcard';
	}
}

/** The teal line on a card: the server's words, else a plain default for the reason; one line, trimmed. */
export function reasonLine(reason: string | null | undefined, reasonText: string | null | undefined): string {
	const t = (reasonText ?? '').replace(/\s+/g, ' ').trim();
	const line = t || DEFAULT_REASON_TEXT[normalizeReason(reason)];
	return line.length > REASON_MAX ? `${line.slice(0, REASON_MAX - 1).trimEnd()}…` : line;
}

type SessionCardIn<L> = {reason?: string | null; reason_text?: string | null; link?: L | null};

/** recall_session's cards as RecallCards; drops cards without a link and repeats of the same save. */
export function cardsFromSession<L extends {id: string}>(cards: SessionCardIn<L>[] | null | undefined): RecallCard<L>[] {
	const seen = new Set<string>();
	const out: RecallCard<L>[] = [];
	for (const c of cards ?? []) {
		const link = c?.link;
		if (!link || link.id == null || seen.has(String(link.id))) continue;
		seen.add(String(link.id));
		out.push({reason: normalizeReason(c.reason), reasonText: reasonLine(c.reason, c.reason_text), link});
	}
	return out;
}

/** recall_links' saves as RecallCards (fallback mode). */
export function cardsFromRecallLinks<L extends {id: string}>(links: L[] | null | undefined, size: number): RecallCard<L>[] {
	const seen = new Set<string>();
	const out: RecallCard<L>[] = [];
	for (const link of links ?? []) {
		if (!link || link.id == null || seen.has(String(link.id))) continue;
		seen.add(String(link.id));
		out.push({reason: FALLBACK_REASON, reasonText: FALLBACK_REASON_TEXT, link});
		if (out.length >= size) break;
	}
	return out;
}

type ErrorLike = {
	message?: string;
	graphQLErrors?: ReadonlyArray<{message?: string} | null | undefined> | null;
	networkError?: {result?: unknown} | null;
	errors?: ReadonlyArray<{message?: string} | null | undefined> | null;
} | null | undefined;

function errorMessages(error: ErrorLike): string[] {
	if (!error) return [];
	const out: string[] = [];
	const push = (list: unknown) => {
		if (!Array.isArray(list)) return;
		for (const e of list) if (e && typeof (e as {message?: unknown}).message === 'string') out.push((e as {message: string}).message);
	};
	push(error.graphQLErrors);
	push(error.errors);
	const result = error.networkError?.result;
	if (result && typeof result === 'object') push((result as {errors?: unknown}).errors);
	if (typeof error.message === 'string' && error.message) out.push(error.message);
	return out;
}

/**
 * True when the server does not know this field yet: graphql-ruby says "Field 'x' doesn't exist on
 * type 'Query'", graphql-js "Cannot query field \"x\" on type". The field name must be in the
 * message, so an offline or server error does not count (it shows a retry instead).
 */
export function isUnknownFieldError(error: ErrorLike, field: string): boolean {
	const name = field.toLowerCase();
	return errorMessages(error).some(raw => {
		const m = raw.toLowerCase();
		if (!m.includes(name)) return false;
		return (
			m.includes("doesn't exist on type") ||
			m.includes('does not exist on type') ||
			m.includes('cannot query field') ||
			m.includes('undefined field') ||
			m.includes('unknown field') ||
			m.includes("isn't defined") ||
			m.includes('is not defined on')
		);
	});
}
