/**
 * Reading the web app's chat answer (POST app.betterstacks.com/api/v2/ask, dashboard
 * app/api/v2/ask/route.ts). The route answers with the AI SDK v5 UI message stream over SSE:
 * one `data: {json}` event per chunk, a blank line between events, `data: [DONE]` at the end.
 *
 * - `start` carries the answer's id and its metadata ({ sources, model, ... });
 * - `text-start` / `text-delta` / `text-end` carry the words (an answer that used tools has one
 *   text block per step: they are joined with a blank line, as the web saves them);
 * - `data-status` is the route's progress (searching, found N sources, writing), never stored;
 * - `message-metadata` updates the metadata (an image answer: { image, linkId, imageTitle });
 * - `error` carries the route's JSON error text ({ error: 'key_invalid', provider }, ...);
 * - tool chunks (`tool-input-available`, `tool-output-available`) say a tool ran; a tool with no
 *   output when the answer ends is waiting for the user's OK, which only the web can give today.
 *
 * Pure (no React, no network) so it is unit-tested in lib/__tests__/askStream.test.ts.
 */

export type AskSourceGroup = 'item' | 'pinned' | 'collection' | 'recent' | 'match';
export type AskUploadKind = 'image' | 'video' | 'audio' | 'document' | 'note';

export type AskSource = {
	/** 1-based citation number, as the answer cites it: [n] */
	n: number;
	/** the save's id */
	id: string;
	title: string;
	url: string;
	host: string;
	snippet: string;
	savedAt: string | null;
	group: AskSourceGroup;
	/** uploads and quick notes (no link): what the save is */
	kind?: AskUploadKind;
};

export type AskMeta = {
	sources?: AskSource[];
	/** a generated image (https URL of the save) */
	image?: string;
	/** the generated image's save */
	linkId?: string;
	imageTitle?: string;
	/** the answer is an image still being made */
	imagePending?: boolean;
	model?: {id: string; provider?: string; via: 'platform' | 'byok'};
};

export type AskStage = 'searching' | 'pins' | 'sources' | 'writing';
export type AskStatus = {stage: AskStage; count?: number};

export type StreamChunk = {type: string; [key: string]: unknown};

/** The stream's end marker (`data: [DONE]`), as a chunk. */
export const DONE_CHUNK: StreamChunk = {type: '[DONE]'};

/**
 * An incremental SSE reader: push text as it arrives (any split, even mid-line), get back the
 * chunks that are complete. `end()` flushes an event that had no trailing blank line.
 */
export function createSSEParser() {
	let buffer = '';

	const parseEvent = (block: string): StreamChunk | null => {
		const data = block
			.split('\n')
			.filter(line => line.startsWith('data:'))
			.map(line => line.slice(5).replace(/^ /, ''))
			.join('\n');
		if (!data) return null;
		if (data.trim() === '[DONE]') return DONE_CHUNK;
		try {
			const json = JSON.parse(data);
			return json && typeof json === 'object' && typeof json.type === 'string' ? (json as StreamChunk) : null;
		} catch {
			return null;
		}
	};

	const drain = (final: boolean): StreamChunk[] => {
		buffer = buffer.replace(/\r\n?/g, '\n');
		const out: StreamChunk[] = [];
		let cut = buffer.indexOf('\n\n');
		while (cut !== -1) {
			const chunk = parseEvent(buffer.slice(0, cut));
			if (chunk) out.push(chunk);
			buffer = buffer.slice(cut + 2);
			cut = buffer.indexOf('\n\n');
		}
		if (final && buffer.trim()) {
			const chunk = parseEvent(buffer);
			if (chunk) out.push(chunk);
			buffer = '';
		}
		return out;
	};

	return {
		push: (text: string) => {
			buffer += text;
			return drain(false);
		},
		end: () => drain(true),
	};
}

/** The answer as it builds up. */
export type AnswerState = {
	/** the answer's message id (the server makes it from the question's: `<id>-answer`) */
	id: string | null;
	text: string;
	metadata: AskMeta;
	/** the route's latest progress, until the first word */
	status: AskStatus | null;
	/** the stream's error text (JSON from the route), if it failed */
	error: string | null;
	done: boolean;
	/** a tool is waiting for the user's OK (delete, task changes): only the web can confirm today */
	awaitingConfirm: boolean;
	/** internal: the text block being written, and tool calls without output yet */
	lastTextId: string | null;
	openTools: string[];
};

export const initialAnswer = (): AnswerState => ({
	id: null,
	text: '',
	metadata: {},
	status: null,
	error: null,
	done: false,
	awaitingConfirm: false,
	lastTextId: null,
	openTools: [],
});

const STAGES: AskStage[] = ['searching', 'pins', 'sources', 'writing'];

export function readStatus(data: unknown): AskStatus | null {
	if (!data || typeof data !== 'object') return null;
	const d = data as Record<string, unknown>;
	if (!STAGES.includes(d.stage as AskStage)) return null;
	const count = typeof d.count === 'number' && Number.isFinite(d.count) ? Math.max(0, Math.floor(d.count)) : undefined;
	return count === undefined ? {stage: d.stage as AskStage} : {stage: d.stage as AskStage, count};
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The progress line's words (the web's lib/v2/askProgress.ts statusLabel). */
export function statusLabel(status: AskStatus | null | undefined): string {
	switch (status?.stage) {
		case 'pins':
			return status.count ? `Reading ${plural(status.count, 'pinned save', 'pinned saves')}…` : 'Reading your pinned saves…';
		case 'sources':
			return status.count ? `Found ${plural(status.count, 'source', 'sources')}` : 'No matching saves, answering anyway';
		case 'writing':
			return 'Writing…';
		default:
			return 'Searching your saves…';
	}
}

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const GROUPS: AskSourceGroup[] = ['item', 'pinned', 'collection', 'recent', 'match'];
const KINDS: AskUploadKind[] = ['image', 'video', 'audio', 'document', 'note'];

/** Sources from the stream or a stored message, dropping anything malformed (the web's readSources). */
export function readSources(value: unknown): AskSource[] {
	if (!Array.isArray(value)) return [];
	const out: AskSource[] = [];
	for (const raw of value) {
		if (!raw || typeof raw !== 'object') continue;
		const s = raw as Record<string, unknown>;
		const n = Number(s.n);
		const id = str(s.id);
		if (!Number.isInteger(n) || n < 1 || !id) continue;
		const kind = KINDS.includes(s.kind as AskUploadKind) ? (s.kind as AskUploadKind) : undefined;
		out.push({
			n,
			id,
			title: str(s.title) || str(s.url) || 'Untitled',
			url: str(s.url),
			host: str(s.host),
			snippet: str(s.snippet),
			savedAt: str(s.savedAt) || null,
			group: GROUPS.includes(s.group as AskSourceGroup) ? (s.group as AskSourceGroup) : 'match',
			...(kind ? {kind} : {}),
		});
	}
	return out;
}

const httpsUrl = (v: unknown): string => {
	const s = str(v).trim();
	return /^https:\/\//i.test(s) ? s : '';
};

/**
 * Metadata from the stream (start / message-metadata / finish) or a stored message (v2 and
 * classic shapes: classic stored images as { type: 'image_generated', savedUrl | generatedImage }).
 */
export function readMeta(value: unknown): AskMeta {
	let m = value;
	if (typeof m === 'string') {
		try {
			m = JSON.parse(m);
		} catch {
			return {};
		}
	}
	if (!m || typeof m !== 'object') return {};
	const meta = m as Record<string, unknown>;
	const out: AskMeta = {};
	if ('sources' in meta) out.sources = readSources(meta.sources);
	const image = httpsUrl(meta.image) || (meta.type === 'image_generated' ? httpsUrl(meta.savedUrl) || httpsUrl(meta.generatedImage) : '');
	if (image) out.image = image;
	const linkId = str(meta.linkId);
	if (linkId && /^[\w-]{1,64}$/.test(linkId)) out.linkId = linkId;
	const title = str(meta.imageTitle) || str(meta.savedTitle);
	if (title) out.imageTitle = title;
	if (typeof meta.imagePending === 'boolean') out.imagePending = meta.imagePending;
	const model = meta.model as Record<string, unknown> | undefined;
	if (model && typeof model === 'object' && str(model.id)) {
		out.model = {id: str(model.id), ...(str(model.provider) ? {provider: str(model.provider)} : {}), via: model.via === 'byok' ? 'byok' : 'platform'};
	}
	return out;
}

const mergeMeta = (a: AskMeta, raw: unknown): AskMeta => ({...a, ...readMeta(raw)});

/** One chunk applied to the answer. Unknown chunk types leave it as it was. */
export function applyChunk(state: AnswerState, chunk: StreamChunk): AnswerState {
	switch (chunk.type) {
		case 'start': {
			const id = str(chunk.messageId);
			return {...state, id: id || state.id, metadata: mergeMeta(state.metadata, chunk.messageMetadata)};
		}
		case 'message-metadata':
			return {...state, metadata: mergeMeta(state.metadata, chunk.messageMetadata)};
		case 'text-start': {
			const id = str(chunk.id);
			// a new block after earlier text (another step): a blank line between them
			const sep = state.text.trim() && id !== state.lastTextId && !state.text.endsWith('\n\n') ? '\n\n' : '';
			return {...state, text: state.text + sep, lastTextId: id};
		}
		case 'text-delta': {
			const delta = str(chunk.delta);
			return delta ? {...state, text: state.text + delta, status: null} : state;
		}
		case 'data-status': {
			const status = readStatus(chunk.data);
			return status ? {...state, status} : state;
		}
		case 'tool-input-available':
		case 'tool-input-start': {
			const id = str(chunk.toolCallId);
			return id && !state.openTools.includes(id) ? {...state, openTools: [...state.openTools, id]} : state;
		}
		case 'tool-output-available':
		case 'tool-output-error': {
			const id = str(chunk.toolCallId);
			return {...state, openTools: state.openTools.filter(t => t !== id)};
		}
		case 'error':
			return {...state, error: str(chunk.errorText) || 'model_failed', status: null};
		case 'finish':
		case '[DONE]':
			return {
				...state,
				metadata: chunk.type === 'finish' ? mergeMeta(state.metadata, chunk.messageMetadata) : state.metadata,
				done: true,
				status: null,
				awaitingConfirm: state.openTools.length > 0,
			};
		default:
			return state;
	}
}

/** A whole stream's text, read at once (tests, and a response that arrived without streaming). */
export function readWholeStream(body: string): AnswerState {
	const parser = createSSEParser();
	return [...parser.push(body), ...parser.end()].reduce(applyChunk, initialAnswer());
}
