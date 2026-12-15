import {citationNumber, citedSources, hostLabel, linkCitations, sourceMeta, sourcesToShow} from '../ask/citations';
import type {AskSource} from '../ask/stream';

const src = (n: number, extra: Partial<AskSource> = {}): AskSource => ({
	n,
	id: String(100 + n),
	title: `Save ${n}`,
	url: `https://www.site${n}.com/a`,
	host: '',
	snippet: '',
	savedAt: null,
	group: 'match',
	...extra,
});

describe('citations', () => {
	it('links [n] only for sources that exist', () => {
		expect(linkCitations('A [1] B [2] C [3]', 2)).toBe('A [1](#ask-src-1) B [2](#ask-src-2) C [3]');
		// already a link, or a reference definition: left alone
		expect(linkCitations('[1](http://x) [1]: y', 2)).toBe('[1](http://x) [1]: y');
	});

	it('reads the number back from the link', () => {
		expect(citationNumber('#ask-src-12')).toBe(12);
		expect(citationNumber('https://x.com')).toBeNull();
		expect(citationNumber(undefined)).toBeNull();
	});

	it('lists cited sources in number order', () => {
		const sources = [src(1), src(2), src(3)];
		expect(citedSources('see [3] and [1][3]', sources).map(s => s.n)).toEqual([1, 3]);
	});

	it('shows all of a short list when nothing is cited, none of a long one', () => {
		expect(sourcesToShow('no cites', [src(1), src(2)]).map(s => s.n)).toEqual([1, 2]);
		expect(sourcesToShow('no cites', [src(1), src(2), src(3), src(4)])).toEqual([]);
		expect(sourcesToShow('x', undefined)).toEqual([]);
	});

	it('describes a source', () => {
		const now = new Date(2026, 11, 15, 12);
		expect(hostLabel('', 'https://www.example.com/a')).toBe('example.com');
		expect(sourceMeta(src(1, {savedAt: new Date(2026, 11, 15, 8).toISOString()}), now)).toBe('site1.com · today');
		expect(sourceMeta(src(2, {kind: 'audio', savedAt: new Date(2026, 9, 3).toISOString()}), now)).toBe('Voice note · in October');
		expect(sourceMeta(src(3, {host: 'news.ycombinator.com'}), now)).toBe('news.ycombinator.com');
	});
});
