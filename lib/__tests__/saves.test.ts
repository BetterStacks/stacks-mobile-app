import {displayTitle, hostOf, saveKind, sourceLabel} from '../saves';

describe('saves helpers', () => {
	it('recognises X, YouTube and LinkedIn', () => {
		expect(saveKind('https://x.com/a/status/1')).toBe('x');
		expect(saveKind('https://mobile.twitter.com/a')).toBe('x');
		expect(saveKind('https://youtu.be/abc')).toBe('youtube');
		expect(saveKind('https://www.youtube.com/watch?v=1')).toBe('youtube');
		expect(saveKind('https://www.linkedin.com/posts/x')).toBe('linkedin');
		expect(saveKind('https://example.com/x.com')).toBe('web');
		expect(saveKind(null)).toBe('web');
	});
	it('labels and titles', () => {
		expect(sourceLabel('https://www.nytimes.com/a')).toBe('nytimes.com');
		expect(sourceLabel('https://x.com/a')).toBe('X post');
		expect(hostOf('not a url')).toBeNull();
		expect(displayTitle({title: '  ', target_url: 'https://example.com/a'})).toBe('example.com');
		expect(displayTitle({title: 'Hello'})).toBe('Hello');
	});
});

import {decodeEntities} from '../saves';

describe('decodeEntities', () => {
	it('shows characters, not entities', () => {
		expect(decodeEntities('Pricing for Figma&#39;s Free plan')).toBe("Pricing for Figma's Free plan");
		expect(decodeEntities('A &amp; B &quot;C&quot; &#x2014; D')).toBe('A & B "C" \u2014 D');
		expect(decodeEntities('&amp;lt;')).toBe('&lt;');
	});
});

import {cleanTitle} from '../saves';

describe('cleanTitle', () => {
	it('treats stored placeholder words as no title', () => {
		expect(cleanTitle('undefined')).toBe('');
		expect(cleanTitle(' null ')).toBe('');
		expect(cleanTitle('Figma&#39;s plans')).toBe("Figma's plans");
	});
});
