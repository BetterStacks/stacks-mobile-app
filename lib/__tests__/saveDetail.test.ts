import {
	bodyText,
	buildChips,
	detailKind,
	inShort,
	isWebUrl,
	metaLine,
	originalUrl,
	pickSavedAt,
	plainText,
	readTimeLabel,
	shareUrl,
	truncate,
	whyNote,
} from '../saveDetail';
import {
	clampHearts,
	createHeartBatcher,
	HEART_BATCH_MAX,
	HEART_DEBOUNCE_MS,
	heartChunks,
	heartFlames,
	heartLabel,
	heartTier,
} from '../hearts';
import {askAboutRoute, openSave, saveRoute} from '../navigation/openSave';

describe('hearts', () => {
	it('tiers and flames', () => {
		expect(heartTier(0)).toBe(0);
		expect(heartTier(4)).toBe(0);
		expect(heartTier(5)).toBe(1);
		expect(heartTier(49)).toBe(1);
		expect(heartTier(50)).toBe(2);
		expect(heartFlames(4)).toBe('');
		expect(heartFlames(5)).toBe('🔥');
		expect(heartFlames(49)).toBe('🔥');
		expect(heartFlames(50)).toBe('🔥🔥');
		expect(heartFlames(999)).toBe('🔥🔥');
	});
	it('never uses a sparkle', () => {
		for (const n of [0, 1, 5, 15, 50, 999]) {
			expect(heartFlames(n)).not.toMatch(/✨/);
			expect(heartLabel(n)).not.toMatch(/✨/);
		}
	});
	it('clamps', () => {
		expect(clampHearts(-3)).toBe(0);
		expect(clampHearts(1200)).toBe(999);
		expect(clampHearts(NaN)).toBe(0);
		expect(heartLabel(1)).toBe('Heart this save, 1 heart');
	});
	it('chunks a batch into calls of at most 20', () => {
		expect(heartChunks(0)).toEqual([]);
		expect(heartChunks(-2)).toEqual([]);
		expect(heartChunks(3)).toEqual([3]);
		expect(heartChunks(20)).toEqual([20]);
		expect(heartChunks(45)).toEqual([HEART_BATCH_MAX, HEART_BATCH_MAX, 5]);
	});

	describe('batcher', () => {
		beforeEach(() => jest.useFakeTimers());
		afterEach(() => jest.useRealTimers());

		it('sends quick taps as one call after the debounce', async () => {
			const sent: number[] = [];
			const settled: (number | null)[] = [];
			const b = createHeartBatcher({
				send: async d => {
					sent.push(d);
					return 10 + d;
				},
				onSettled: c => settled.push(c),
			});
			b.tap();
			b.tap();
			jest.advanceTimersByTime(HEART_DEBOUNCE_MS - 1);
			b.tap();
			expect(sent).toEqual([]);
			expect(b.pending()).toBe(3);
			jest.advanceTimersByTime(HEART_DEBOUNCE_MS);
			await b.flush();
			expect(sent).toEqual([3]);
			expect(settled).toEqual([13]);
			expect(b.pending()).toBe(0);
		});

		it('splits a large batch and flushes on demand', async () => {
			const sent: number[] = [];
			const b = createHeartBatcher({send: async d => (sent.push(d), null)});
			for (let i = 0; i < 25; i++) b.tap();
			await b.flush();
			expect(sent).toEqual([20, 5]);
		});

		it('reports lost hearts on error', async () => {
			const lost: number[] = [];
			let calls = 0;
			const b = createHeartBatcher({
				send: async () => {
					calls += 1;
					if (calls === 2) throw new Error('nope');
					return 20;
				},
				onError: n => lost.push(n),
			});
			for (let i = 0; i < 45; i++) b.tap();
			await b.flush();
			expect(lost).toEqual([25]);
			expect(b.pending()).toBe(0);
		});

		it('cancel drops queued taps', async () => {
			const send = jest.fn(async () => 1);
			const b = createHeartBatcher({send});
			b.tap();
			b.cancel();
			jest.advanceTimersByTime(HEART_DEBOUNCE_MS * 2);
			await b.flush();
			expect(send).not.toHaveBeenCalled();
		});
	});
});

describe('save detail', () => {
	const now = new Date(2026, 11, 15, 12);

	it('prefers source_saved_at over created_at', () => {
		expect(pickSavedAt({source_saved_at: '2024-03-01T10:00:00Z', created_at: '2026-12-01T10:00:00Z'})).toBe('2024-03-01T10:00:00Z');
		expect(pickSavedAt({source_saved_at: null, created_at: '2026-12-01T10:00:00Z'})).toBe('2026-12-01T10:00:00Z');
		expect(pickSavedAt({source_saved_at: 'garbage', created_at: '2026-12-01T10:00:00Z'})).toBe('2026-12-01T10:00:00Z');
		expect(pickSavedAt({})).toBeNull();
	});

	it('read time', () => {
		expect(readTimeLabel('8')).toBe('8 min read');
		expect(readTimeLabel('8 min')).toBe('8 min read');
		expect(readTimeLabel('8 min read')).toBe('8 min read');
		expect(readTimeLabel('0')).toBeNull();
		expect(readTimeLabel('')).toBeNull();
		expect(readTimeLabel(null)).toBeNull();
	});

	it('meta line', () => {
		const today = new Date(2026, 11, 15, 9).toISOString();
		expect(metaLine({id: '1', target_url: 'https://www.example.com/a', read_time: '8', created_at: today}, now)).toBe(
			'example.com · 8 min read · saved today',
		);
		expect(metaLine({id: '1', domain: 'www.nytimes.com', created_at: today}, now)).toBe('nytimes.com · saved today');
		expect(
			metaLine({id: '1', target_url: 'https://x.com/a', created_at: today, source_saved_at: new Date(2026, 11, 14, 9).toISOString()}, now),
		).toBe('X post · saved yesterday');
		expect(metaLine({id: '1', is_quick_note: true}, now)).toBe('Note');
		expect(metaLine({id: '1', is_uploaded_file: true, uploaded_file: {id: 'f', filename: 'deck.pdf'}}, now)).toBe('deck.pdf');
	});

	it('chips: collections first, then tags, no blanks or repeats', () => {
		expect(
			buildChips(
				[{id: '1', name: 'Pricing research'}, {id: '1', name: 'Pricing research'}, {id: '2', name: ' '}, {id: '3', title: 'Reading'}],
				['pricing', 'Pricing', ' ', 'saas'],
			),
		).toEqual([
			{key: 'c:1', label: 'Pricing research', kind: 'collection', id: '1'},
			{key: 'c:3', label: 'Reading', kind: 'collection', id: '3'},
			{key: 't:pricing', label: 'pricing', kind: 'tag'},
			{key: 't:saas', label: 'saas', kind: 'tag'},
		]);
		expect(buildChips(null, undefined)).toEqual([]);
	});

	it('why you saved it and in short', () => {
		expect(whyNote({id: '1', notes: ''})).toBeNull();
		expect(whyNote({id: '1', notes: '  For the pricing rewrite. '})).toBe('For the pricing rewrite.');
		expect(whyNote({id: '1', notes: 'x', is_quick_note: true})).toBeNull();
		expect(inShort({id: '1', summary: 'Short'})).toBe('Short');
		expect(inShort({id: '1', summary: 'Same', title: 'Same'})).toBeNull();
		expect(inShort({id: '1'})).toBeNull();
	});

	it('kinds and body text', () => {
		expect(detailKind({id: '1', is_user_page: true})).toBe('page');
		expect(detailKind({id: '1', is_uploaded_file: true})).toBe('file');
		expect(detailKind({id: '1'})).toBe('link');
		expect(bodyText({id: '1', is_quick_note: true, quick_note: {id: 'q', content: '<p>Buy milk</p><p>and eggs</p>'}})).toBe('Buy milk\nand eggs');
		expect(bodyText({id: '1', is_uploaded_file: true, extracted_text: '# Deck', description: 'd'})).toBe('# Deck');
		expect(bodyText({id: '1', link_content: 'Full text', description: 'Desc'})).toBe('Full text');
		expect(bodyText({id: '1', description: 'Desc'})).toBe('Desc');
		expect(bodyText({id: '1', description: 'Same', summary: 'Same'})).toBeNull();
		expect(bodyText({id: '1'})).toBeNull();
	});

	it('plain text from Lexical JSON and HTML', () => {
		const lexical = JSON.stringify({
			root: {children: [{children: [{text: 'Hello '}, {text: 'world'}]}, {children: [{text: 'Second'}]}]},
		});
		expect(plainText(lexical)).toBe('Hello world\n\nSecond');
		expect(plainText('a &amp; b<br/>c')).toBe('a & b\nc');
		expect(plainText('just text')).toBe('just text');
		expect(plainText(null)).toBe('');
	});

	it('truncates at a word', () => {
		expect(truncate('short', 10)).toBe('short');
		expect(truncate('aaaa bbbb cccc dddd', 15)).toBe('aaaa bbbb cccc…');
		expect(truncate('abcdefghijklmnop', 10)).toBe('abcdefghij…');
	});

	it('original and share addresses', () => {
		expect(originalUrl({id: '1', is_uploaded_file: true, uploaded_file: {id: 'f', file_url: 'https://s3/x.pdf'}, target_url: 'x'})).toBe('https://s3/x.pdf');
		expect(originalUrl({id: '1', target_url: 'https://a.com'})).toBe('https://a.com');
		expect(shareUrl({id: '1', is_user_page: true, target_url: 'https://a.com'})).toBeNull();
		expect(shareUrl({id: '1', target_url: 'mailto:a@b.c'})).toBeNull();
		expect(shareUrl({id: '1', target_url: 'https://a.com'})).toBe('https://a.com');
		expect(isWebUrl('HTTP://a')).toBe(true);
		expect(isWebUrl('stacks://x')).toBe(false);
	});
});

describe('openSave', () => {
	it('pushes the detail route with a string id', () => {
		const push = jest.fn();
		expect(openSave({push}, 42)).toBe(true);
		expect(push).toHaveBeenCalledWith({pathname: '/save/[id]', params: {id: '42'}});
		expect(saveRoute('7')).toEqual({pathname: '/save/[id]', params: {id: '7'}});
	});
	it('ignores a missing id', () => {
		const push = jest.fn();
		expect(openSave({push}, undefined)).toBe(false);
		expect(openSave({push}, '')).toBe(false);
		expect(push).not.toHaveBeenCalled();
	});
	it('ask about this', () => {
		expect(askAboutRoute(5)).toEqual({pathname: '/dashboard/ai', params: {about: '5'}});
	});
});

import {readerMarkdown} from '../saveDetail';

describe('readerMarkdown', () => {
	const base = 'https://www.apple.com/airpods-pro/';
	it('resolves relative images against the page', () => {
		expect(readerMarkdown('![](/v/airpods/icon.png)', base)).toBe('![](https://www.apple.com/v/airpods/icon.png)');
	});
	it('drops images it cannot resolve', () => {
		expect(readerMarkdown('a\n\n![](/x.png)\n\nb', null)).toBe('a\n\nb');
	});
	it('turns footnote anchors into text', () => {
		expect(readerMarkdown('family.[4](#footnote-6)', base)).toBe('family.4');
	});
	it('keeps absolute links and resolves relative ones', () => {
		expect(readerMarkdown('[Buy](/shop/buy)', base)).toBe('[Buy](https://www.apple.com/shop/buy)');
		expect(readerMarkdown('[X](https://x.com)', base)).toBe('[X](https://x.com)');
	});
});

import {collapseNumberRuns} from '../saveDetail';

describe('collapseNumberRuns', () => {
	it('collapses long number lists', () => {
		const run = Array.from({length: 1854}, (_, i) => (i % 2 ? '-0.198' : '0.234')).join(', ');
		expect(collapseNumberRuns(`[${run}]`)).toBe('[0.234, -0.198, 0.234, … 1,851 more numbers]');
	});
	it('leaves short lists and prose alone', () => {
		expect(collapseNumberRuns('Sizes 1, 2, 3 and 4.')).toBe('Sizes 1, 2, 3 and 4.');
	});
});


describe('plainText for pages', () => {
	it('shows nothing for an empty page, never the raw editor data', () => {
		const empty = JSON.stringify({root: {children: [{children: [{text: '', type: 'text'}], type: 'paragraph'}], type: 'root'}});
		expect(plainText(empty)).toBe('');
	});
	it('reads the text of a page', () => {
		const page = JSON.stringify({root: {children: [{children: [{text: 'Hello', type: 'text'}], type: 'paragraph'}], type: 'root'}});
		expect(plainText(page)).toBe('Hello');
	});
});
