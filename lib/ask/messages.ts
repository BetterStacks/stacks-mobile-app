/**
 * The Ask screen's messages, and what goes to the web app's chat route (POST /api/v2/ask):
 * { messages (AI SDK UI messages), chatId (uuid: the route saves the chat), newChat, context, ... }.
 * Saved chats read back from GraphQL chat_messages into the same shape (dashboard lib/v2/chats.ts).
 * Pure, unit-tested in lib/__tests__/askMessages.test.ts.
 */
import {readMeta, type AskMeta} from './stream';

export type ChatMsg = {
	id: string;
	role: 'user' | 'assistant';
	text: string;
	meta: AskMeta;
	/** a question for an image (the route makes one instead of answering) */
	intent?: 'image';
};

/** The web's context ids: "Ask about this" sets itemId; follow-ups keep it. */
export type AskContext = {itemId?: string; collectionId?: string; workspaceId?: string; pinnedIds?: string[]};

/** How much history goes with a question (the web's SEND_HISTORY). */
export const SEND_HISTORY = 16;

/** The route's message id rule; anything else gets replaced by the server. */
const ID_RE = /^[\w-]{1,64}$/;

/** The answer's id the route gives an answer, from its question's (the web's answerIdFor). */
export const answerIdFor = (questionId: string): string => `${questionId}-answer`.slice(0, 120);

export type UIMessageOut = {
	id: string;
	role: 'user' | 'assistant';
	parts: {type: 'text'; text: string}[];
	metadata?: {intent: 'image'};
};

/** The last SEND_HISTORY messages with words, as UI messages. */
export function toRequestMessages(messages: ChatMsg[], max = SEND_HISTORY): UIMessageOut[] {
	return messages
		.filter(m => m.text.trim())
		.slice(-max)
		.map(m => ({
			id: m.id,
			role: m.role,
			parts: [{type: 'text' as const, text: m.text}],
			...(m.role === 'user' && m.intent === 'image' ? {metadata: {intent: 'image' as const}} : {}),
		}));
}

export const ASK_SOURCE = 'stacks_chat';

export function askRequestBody(input: {chatId: string; messages: ChatMsg[]; context?: AskContext; timezone?: string | null}) {
	const messages = toRequestMessages(input.messages);
	const context: AskContext = {};
	const c = input.context ?? {};
	if (c.itemId && ID_RE.test(c.itemId)) context.itemId = c.itemId;
	if (c.collectionId && ID_RE.test(c.collectionId)) context.collectionId = c.collectionId;
	if (c.workspaceId && ID_RE.test(c.workspaceId)) context.workspaceId = c.workspaceId;
	const pins = (c.pinnedIds ?? []).filter(id => ID_RE.test(id));
	if (pins.length) context.pinnedIds = pins;
	return {
		id: input.chatId,
		chatId: input.chatId,
		trigger: 'submit-message' as const,
		// one question and nothing before it: the chat's first turn
		newChat: messages.length === 1,
		messages,
		context,
		source: ASK_SOURCE,
		...(input.timezone ? {timezone: input.timezone} : {}),
	};
}

export type RawChatMessage = {
	chat_message_uuid?: string | null;
	id?: string | number | null;
	content?: string | null;
	role?: string | null;
	metadata?: unknown;
	created_at?: string | null;
};

const isDeleted = (metadata: unknown): boolean => {
	let m = metadata;
	if (typeof m === 'string') {
		try {
			m = JSON.parse(m);
		} catch {
			return false;
		}
	}
	return !!m && typeof m === 'object' && ((m as Record<string, unknown>).deleted === true || (m as Record<string, unknown>).deleted === 'true');
};

const intentOf = (metadata: unknown): 'image' | undefined => {
	let m = metadata;
	if (typeof m === 'string') {
		try {
			m = JSON.parse(m);
		} catch {
			return undefined;
		}
	}
	return m && typeof m === 'object' && (m as Record<string, unknown>).intent === 'image' ? 'image' : undefined;
};

/** A saved chat's rows (oldest first) as the screen's messages; deleted and empty rows are skipped. */
export function storedToMessages(raw: RawChatMessage[]): ChatMsg[] {
	const out: ChatMsg[] = [];
	raw.forEach((m, i) => {
		if (m.role !== 'user' && m.role !== 'assistant') return;
		if (isDeleted(m.metadata)) return;
		const text = m.content ?? '';
		const meta = readMeta(m.metadata);
		if (!text.trim() && !meta.image) return;
		const uuid = typeof m.chat_message_uuid === 'string' ? m.chat_message_uuid : '';
		const intent = m.role === 'user' ? intentOf(m.metadata) : undefined;
		out.push({
			id: uuid || `msg-${m.id ?? i}`,
			role: m.role,
			text,
			meta,
			...(intent ? {intent} : {}),
		});
	});
	return out;
}

/** The title the web gives a chat with none (it uses the first question, clipped). */
export const chatTitle = (title: string | null | undefined): string => (title ?? '').trim() || 'New chat';

/**
 * The scope a saved chat was asked in, for follow-ups (the web's chatScopeFrom): the latest
 * question that stored one. Only the ids the route reads are kept.
 */
export function scopeFromStored(raw: RawChatMessage[]): AskContext {
	for (let i = raw.length - 1; i >= 0; i--) {
		const m = raw[i];
		if (m.role !== 'user') continue;
		let meta = m.metadata;
		if (typeof meta === 'string') {
			try {
				meta = JSON.parse(meta);
			} catch {
				continue;
			}
		}
		if (!meta || typeof meta !== 'object' || !('scope' in meta)) continue;
		const scope = (meta as {scope?: unknown}).scope;
		if (!scope || typeof scope !== 'object') return {};
		const s = scope as Record<string, unknown>;
		const out: AskContext = {};
		if (typeof s.itemId === 'string' && ID_RE.test(s.itemId)) out.itemId = s.itemId;
		if (typeof s.collectionId === 'string' && ID_RE.test(s.collectionId)) out.collectionId = s.collectionId;
		if (typeof s.workspaceId === 'string' && ID_RE.test(s.workspaceId)) out.workspaceId = s.workspaceId;
		return out;
	}
	return {};
}
