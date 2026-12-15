import {FLUSH_PAGE_JS, isFlushedMessage, pageEditorUrl} from '../pageEditor';

describe('page editor helpers', () => {
	it('passes the colour scheme to the web page', () => {
		expect(pageEditorUrl('42', 'tok', true)).toBe('https://app.betterstacks.com/page?pageId=42&gqlToken=tok&theme=dark');
		expect(pageEditorUrl('42', 'tok', false)).toMatch(/&theme=light$/);
	});
	it('recognises the page saying it has saved', () => {
		expect(isFlushedMessage(JSON.stringify({type: 'stacks-page-flushed', ok: true}))).toBe(true);
		expect(isFlushedMessage(JSON.stringify({type: 'other'}))).toBe(false);
		expect(isFlushedMessage('not json')).toBe(false);
		expect(isFlushedMessage(undefined)).toBe(false);
	});
	it('the injected script calls the page hook and ends with true', () => {
		expect(FLUSH_PAGE_JS).toContain('window.stacksPageFlush()');
		expect(FLUSH_PAGE_JS.trim().endsWith('true;')).toBe(true);
	});
});
