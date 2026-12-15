/**
 * One question to the web app's chat route, read as it streams.
 *
 * POST https://app.betterstacks.com/api/v2/ask with the user's Stacks token in X-Authorization
 * (the same token the Apollo client sends). It answers an AI SDK UI message stream over SSE
 * (lib/ask/stream.ts), or JSON { error, limit? } with a 4xx/5xx before anything runs.
 *
 * Streaming uses expo/fetch (part of the expo package, no extra native module): React Native's
 * own fetch has no response body stream. With no stream (or no TextDecoder), the whole body is
 * read at the end instead, so the answer still arrives, just at once.
 */
import {fetch as expoFetch} from 'expo/fetch';
import {getValueFromStorage} from '@/utils/storage/getStorage';
import {applyChunk, createSSEParser, initialAnswer, type AnswerState} from './stream';
import {askRequestBody, type AskContext, type ChatMsg} from './messages';

export const ASK_URL = 'https://app.betterstacks.com/api/v2/ask';

export type AskRequest = {chatId: string; messages: ChatMsg[]; context?: AskContext};

const timezone = (): string | null => {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
	} catch {
		return null;
	}
};

/**
 * Sends the question and calls `onUpdate` with the answer as it builds. Resolves with the final
 * state; a failure before the stream (402 limit, no key, network) comes back as state.error
 * (the route's JSON text, or '{"error":"network"}'). Abort with `signal` (Stop).
 */
export async function streamAsk(req: AskRequest, onUpdate: (s: AnswerState) => void, signal?: AbortSignal): Promise<AnswerState> {
	let state = initialAnswer();
	const set = (s: AnswerState) => {
		state = s;
		onUpdate(s);
	};
	const token = ((await getValueFromStorage('token')) as string | null) ?? '';
	let res: Awaited<ReturnType<typeof expoFetch>>;
	try {
		res = await expoFetch(ASK_URL, {
			method: 'POST',
			headers: {'Content-Type': 'application/json', Accept: 'text/event-stream', 'X-Authorization': token},
			body: JSON.stringify(askRequestBody({...req, timezone: timezone()})),
			signal,
		});
	} catch (e) {
		if (signal?.aborted) return {...state, done: true};
		set({...state, error: JSON.stringify({error: 'network'}), done: true});
		return state;
	}

	if (!res.ok) {
		let body = '';
		try {
			body = await res.text();
		} catch {
			// nothing to read
		}
		const looksJson = body.trim().startsWith('{');
		set({...state, error: looksJson ? body : JSON.stringify({error: res.status === 401 ? 'unauthorized' : 'model_failed'}), done: true});
		return state;
	}

	const parser = createSSEParser();
	const feed = (text: string) => {
		const chunks = parser.push(text);
		if (chunks.length) set(chunks.reduce(applyChunk, state));
	};

	try {
		const reader = typeof TextDecoder !== 'undefined' ? res.body?.getReader() : undefined;
		if (reader) {
			const decoder = new TextDecoder();
			for (;;) {
				const {done, value} = await reader.read();
				if (done) break;
				if (value) feed(decoder.decode(value, {stream: true}));
			}
			feed(decoder.decode());
		} else {
			feed(await res.text());
		}
		const rest = parser.end();
		set({...rest.reduce(applyChunk, state), done: true});
	} catch (e) {
		if (signal?.aborted) {
			set({...state, done: true});
			return state;
		}
		// the stream broke mid-answer: keep what arrived, say it failed
		set({...state, error: state.error ?? JSON.stringify({error: 'network'}), done: true});
	}
	return state;
}
