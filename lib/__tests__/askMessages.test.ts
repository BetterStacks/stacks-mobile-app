import {answerIdFor, askRequestBody, storedToMessages, toRequestMessages, type ChatMsg} from '../ask/messages';

const q = (id: string, text: string, extra: Partial<ChatMsg> = {}): ChatMsg => ({id, role: 'user', text, meta: {}, ...extra});
const a = (id: string, text: string): ChatMsg => ({id, role: 'assistant', text, meta: {}});

describe('ask request', () => {
	it('sends UI messages with text parts, the image intent, and the first-turn flag', () => {
		const body = askRequestBody({chatId: 'c-1', messages: [q('q1', 'Hi')], context: {itemId: '42'}, timezone: 'Europe/London'});
		expect(body).toEqual({
			id: 'c-1',
			chatId: 'c-1',
			trigger: 'submit-message',
			newChat: true,
			messages: [{id: 'q1', role: 'user', parts: [{type: 'text', text: 'Hi'}]}],
			context: {itemId: '42'},
			source: 'stacks_chat',
			timezone: 'Europe/London',
		});
		const follow = askRequestBody({chatId: 'c-1', messages: [q('q1', 'Hi'), a('q1-answer', 'Hello'), q('q2', 'a cat', {intent: 'image'})]});
		expect(follow.newChat).toBe(false);
		expect(follow.messages[2]).toEqual({id: 'q2', role: 'user', parts: [{type: 'text', text: 'a cat'}], metadata: {intent: 'image'}});
		expect(follow.context).toEqual({});
	});

	it('drops empty messages, keeps the last 16, and bad context ids', () => {
		const many = Array.from({length: 20}, (_, i) => q(`q${i}`, `m${i}`));
		const out = toRequestMessages([...many, a('x', '  ')]);
		expect(out).toHaveLength(16);
		expect(out[15].id).toBe('q19');
		expect(askRequestBody({chatId: 'c', messages: many, context: {itemId: 'bad id!', pinnedIds: ['1', 'no way']}}).context).toEqual({pinnedIds: ['1']});
	});

	it('makes the answer id from the question id', () => {
		expect(answerIdFor('abc')).toBe('abc-answer');
	});
});

describe('stored chats', () => {
	it('reads rows back, skipping deleted, empty and system rows', () => {
		const out = storedToMessages([
			{chat_message_uuid: 'u1', content: 'What about pricing?', role: 'user', metadata: {scope: {}}},
			{chat_message_uuid: 'u2', content: 'See [1].', role: 'assistant', metadata: '{"sources":[{"n":1,"id":"5","title":"P"}]}'},
			{chat_message_uuid: 'u3', content: 'gone', role: 'user', metadata: {deleted: true}},
			{id: 9, content: '', role: 'assistant', metadata: {type: 'image_generated', generatedImage: 'https://i/x.png'}},
			{id: 10, content: 'sys', role: 'system'},
			{id: 11, content: '  ', role: 'user'},
			{id: 12, content: 'a dog', role: 'user', metadata: {intent: 'image'}},
		]);
		expect(out.map(m => m.id)).toEqual(['u1', 'u2', 'msg-9', 'msg-12']);
		expect(out[1].meta.sources?.[0].id).toBe('5');
		expect(out[2].meta.image).toBe('https://i/x.png');
		expect(out[3].intent).toBe('image');
	});
});

describe('scopeFromStored', () => {
	it('takes the latest stored scope, skipping classic questions', () => {
		const {scopeFromStored} = require('../ask/messages');
		expect(
			scopeFromStored([
				{role: 'user', metadata: {scope: {itemId: '1'}}},
				{role: 'assistant', metadata: {scope: {itemId: 'x'}}},
				{role: 'user', metadata: '{"scope":{"collectionId":"7","view":"grid"}}'},
				{role: 'user', metadata: {type: 'attachment'}},
			]),
		).toEqual({collectionId: '7'});
		expect(scopeFromStored([{role: 'user', metadata: {scope: {}}}, {role: 'user'}])).toEqual({});
	});
});
