import {applyChunk, createSSEParser, initialAnswer, readMeta, readWholeStream, statusLabel} from '../ask/stream';

const ev = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;

const sources = [
	{n: 1, id: '101', title: 'Pricing a first plan', url: 'https://a.com/p', host: 'a.com', snippet: '', savedAt: '2026-12-01T10:00:00Z', group: 'match'},
	{n: 2, id: '102', title: 'Yearly vs monthly', url: 'https://x.com/t', host: 'x.com', snippet: '', savedAt: null, group: 'match'},
];

const fixture =
	ev({type: 'data-status', data: {stage: 'searching'}, transient: true}) +
	ev({type: 'data-status', data: {stage: 'sources', count: 2}, transient: true}) +
	ev({type: 'start', messageId: 'q1-answer', messageMetadata: {sources, model: {id: 'gemini', via: 'platform'}}}) +
	ev({type: 'start-step'}) +
	ev({type: 'text-start', id: 't0'}) +
	ev({type: 'text-delta', id: 't0', delta: 'Start with one plan [1], '}) +
	ev({type: 'text-delta', id: 't0', delta: 'offer yearly [2].'}) +
	ev({type: 'text-end', id: 't0'}) +
	ev({type: 'finish-step'}) +
	ev({type: 'finish'}) +
	'data: [DONE]\n\n';

describe('SSE parser', () => {
	it('reads a whole UI message stream', () => {
		const s = readWholeStream(fixture);
		expect(s.id).toBe('q1-answer');
		expect(s.text).toBe('Start with one plan [1], offer yearly [2].');
		expect(s.metadata.sources?.map(x => x.id)).toEqual(['101', '102']);
		expect(s.metadata.model).toEqual({id: 'gemini', via: 'platform'});
		expect(s.done).toBe(true);
		expect(s.error).toBeNull();
		expect(s.status).toBeNull();
		expect(s.awaitingConfirm).toBe(false);
	});

	it('gives the same answer however the text is split', () => {
		const whole = readWholeStream(fixture);
		for (const size of [1, 3, 7, 50]) {
			const p = createSSEParser();
			const chunks = [];
			for (let i = 0; i < fixture.length; i += size) chunks.push(...p.push(fixture.slice(i, i + size)));
			chunks.push(...p.end());
			const s = chunks.reduce(applyChunk, initialAnswer());
			expect(s.text).toBe(whole.text);
			expect(s.id).toBe(whole.id);
		}
	});

	it('handles CRLF, a missing final blank line, junk and unknown types', () => {
		const p = createSSEParser();
		const out = [
			...p.push(': comment\r\n\r\n'),
			...p.push('data: not json\r\n\r\n'),
			...p.push('data: {"type":"reasoning-delta","delta":"x"}\r\n\r\n'),
			...p.push('data: {"type":"text-delta","delta":"hi"}'),
			...p.end(),
		];
		expect(out.map(c => c.type)).toEqual(['reasoning-delta', 'text-delta']);
		expect(out.reduce(applyChunk, initialAnswer()).text).toBe('hi');
	});

	it('keeps the status until the first word', () => {
		let s = applyChunk(initialAnswer(), {type: 'data-status', data: {stage: 'writing'}});
		expect(statusLabel(s.status)).toBe('Writing…');
		s = applyChunk(s, {type: 'text-delta', delta: 'A'});
		expect(s.status).toBeNull();
		expect(applyChunk(initialAnswer(), {type: 'data-status', data: {stage: 'bogus'}}).status).toBeNull();
	});

	it('joins text from several steps with a blank line', () => {
		const s = readWholeStream(
			ev({type: 'text-start', id: 'a'}) + ev({type: 'text-delta', id: 'a', delta: 'Looking.'}) + ev({type: 'text-end', id: 'a'}) +
				ev({type: 'tool-input-available', toolCallId: 'c1', toolName: 'search'}) + ev({type: 'tool-output-available', toolCallId: 'c1'}) +
				ev({type: 'text-start', id: 'b'}) + ev({type: 'text-delta', id: 'b', delta: 'Found it.'}) + ev({type: 'finish'}),
		);
		expect(s.text).toBe('Looking.\n\nFound it.');
		expect(s.awaitingConfirm).toBe(false);
	});

	it('flags a tool still waiting for an OK when the answer ends', () => {
		const s = readWholeStream(ev({type: 'tool-input-available', toolCallId: 'c9', toolName: 'delete_items'}) + ev({type: 'finish'}));
		expect(s.awaitingConfirm).toBe(true);
	});

	it('keeps the error text of an error chunk', () => {
		const s = readWholeStream(ev({type: 'start'}) + ev({type: 'text-delta', delta: 'Par'}) + ev({type: 'error', errorText: '{"error":"rate_limited","provider":"openai"}'}));
		expect(s.text).toBe('Par');
		expect(s.error).toBe('{"error":"rate_limited","provider":"openai"}');
	});

	it('reads an image answer from metadata updates', () => {
		const s = readWholeStream(
			ev({type: 'start', messageId: 'q2-answer', messageMetadata: {imagePending: true}}) +
				ev({type: 'text-delta', id: 'image', delta: 'Here is your image.'}) +
				ev({type: 'message-metadata', messageMetadata: {imagePending: false, image: 'https://cdn.x/i.png', linkId: '55', imageTitle: 'AI image: cat'}}) +
				ev({type: 'finish'}),
		);
		expect(s.metadata).toMatchObject({imagePending: false, image: 'https://cdn.x/i.png', linkId: '55', imageTitle: 'AI image: cat'});
	});
});

describe('readMeta', () => {
	it('reads stored v2 and classic metadata, dropping bad sources and non-https images', () => {
		expect(readMeta('{"sources":[{"n":1,"id":"7","title":"T"},{"n":0,"id":"8"},{"id":"9"}]}').sources?.map(s => s.id)).toEqual(['7']);
		expect(readMeta({type: 'image_generated', savedUrl: 'https://s/i.png', savedTitle: 'AI image: x'})).toEqual({image: 'https://s/i.png', imageTitle: 'AI image: x'});
		expect(readMeta({image: 'http://insecure/i.png'}).image).toBeUndefined();
		expect(readMeta('not json')).toEqual({});
		expect(readMeta(null)).toEqual({});
	});
});
