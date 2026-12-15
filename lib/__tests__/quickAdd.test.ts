import {classifyQuickAdd, clipboardLink} from '../quickAdd';

describe('classifyQuickAdd', () => {
	it('saves a single address as a link', () => {
		expect(classifyQuickAdd(' https://vercel.com/ai-gateway ')).toEqual({kind: 'link', url: 'https://vercel.com/ai-gateway'});
		expect(classifyQuickAdd('figma.com/pricing')).toEqual({kind: 'link', url: 'https://figma.com/pricing'});
	});
	it('saves words as a note', () => {
		expect(classifyQuickAdd('read the figma pricing page')).toEqual({kind: 'note', text: 'read the figma pricing page'});
		expect(classifyQuickAdd('idea')).toEqual({kind: 'note', text: 'idea'});
		expect(classifyQuickAdd('see https://x.com later')).toEqual({kind: 'note', text: 'see https://x.com later'});
	});
	it('ignores empty input', () => {
		expect(classifyQuickAdd('   ')).toEqual({kind: 'empty'});
	});
});

describe('clipboardLink', () => {
	it('offers copied web links only', () => {
		expect(clipboardLink('https://www.vercel.com/ai-gateway/')).toEqual({url: 'https://www.vercel.com/ai-gateway/', label: 'vercel.com/ai-gateway'});
		expect(clipboardLink('hello world')).toBeNull();
		expect(clipboardLink(null)).toBeNull();
	});
});
