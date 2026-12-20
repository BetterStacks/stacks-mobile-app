import {Linking} from 'react-native';
import {_resetLinkViewer, domainOf, isWebSave, measureFrom, linkKind, openLink, pickTitle, samePage, setLinkViewerListener, staysInViewer} from '../linkViewer';

describe('linkKind', () => {
	it('sends http(s) to the card', () => {
		expect(linkKind('https://example.com/a')).toBe('web');
		expect(linkKind(' HTTP://example.com ')).toBe('web');
	});
	it('sends other schemes to the system', () => {
		expect(linkKind('mailto:a@b.com')).toBe('external');
		expect(linkKind('tel:+15551234')).toBe('external');
		expect(linkKind('spotify:track:123')).toBe('external');
	});
	it('ignores empty or relative addresses', () => {
		expect(linkKind('')).toBe('none');
		expect(linkKind(null)).toBe('none');
		expect(linkKind('/relative/path')).toBe('none');
		expect(linkKind('https://')).toBe('none');
	});
});

describe('domainOf', () => {
	it('drops www and the path', () => {
		expect(domainOf('https://www.Example.com/a?b#c')).toBe('example.com');
		expect(domainOf('http://sub.site.org:8080/x')).toBe('sub.site.org');
		expect(domainOf('nope')).toBe('');
	});
});

describe('samePage', () => {
	it('ignores scheme, www, trailing slash and fragment', () => {
		expect(samePage('https://www.a.com/x/', 'http://a.com/x#top')).toBe(true);
		expect(samePage('https://a.com/x', 'https://a.com/y')).toBe(false);
		expect(samePage('', '')).toBe(false);
	});
});

describe('pickTitle', () => {
	it('prefers the page title, then the given one, then the domain', () => {
		expect(pickTitle('Real title', 'Saved', 'https://a.com')).toBe('Real title');
		expect(pickTitle('https://a.com', 'Saved', 'https://a.com')).toBe('Saved');
		expect(pickTitle('', 'https://a.com/x', 'https://www.a.com/x')).toBe('a.com');
		expect(pickTitle('about:blank', null, 'https://a.com')).toBe('a.com');
		// Android, while loading
		expect(pickTitle('en.wikipedia.org/wiki/Bookmark', 'Saved', 'https://en.wikipedia.org/wiki/Bookmark')).toBe('Saved');
		expect(pickTitle('www.a.com/x?y=1', null, 'https://www.a.com/x?y=1')).toBe('a.com');
	});
});

describe('staysInViewer', () => {
	it('keeps web navigation, lets other schemes out', () => {
		expect(staysInViewer('https://a.com')).toBe(true);
		expect(staysInViewer('about:blank')).toBe(true);
		expect(staysInViewer('mailto:x@y.z')).toBe(false);
		expect(staysInViewer('intent://scan/#Intent;scheme=zxing;end')).toBe(false);
	});
});

describe('openLink', () => {
	beforeEach(() => _resetLinkViewer());

	it('queues requests until the host mounts, then delivers them', () => {
		expect(openLink({url: 'https://a.com', title: 'A'})).toBe(true);
		const got: string[] = [];
		const off = setLinkViewerListener(r => got.push(r.url));
		expect(got).toEqual(['https://a.com']);
		openLink({url: ' https://b.com '});
		expect(got).toEqual(['https://a.com', 'https://b.com']);
		off();
	});

	it('opens other schemes with the system and ignores junk', () => {
		const spy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
		const got: string[] = [];
		setLinkViewerListener(r => got.push(r.url));
		expect(openLink({url: 'mailto:a@b.com'})).toBe(true);
		expect(spy).toHaveBeenCalledWith('mailto:a@b.com');
		expect(openLink({url: ''})).toBe(false);
		expect(got).toEqual([]);
		spy.mockRestore();
	});
});

describe('isWebSave', () => {
	it('opens web links in the viewer', () => {
		expect(isWebSave({target_url: 'https://www.pinterest.com/pin/1/'})).toBe(true);
		expect(isWebSave({target_url: 'https://x.com/a/status/1?s=20'})).toBe(true);
	});
	it('keeps pages, notes, voice notes, uploads and files on their own screens', () => {
		expect(isWebSave({target_url: 'https://app.betterstacks.com/pages/18449', is_user_page: true})).toBe(false);
		expect(isWebSave({target_url: 'https://app.betterstacks.com/pages/18449'})).toBe(false);
		expect(isWebSave({target_url: 'https://a.com/x', user_page: {id: 1}})).toBe(false);
		expect(isWebSave({target_url: 'https://a.com/x', is_quick_note: true})).toBe(false);
		expect(isWebSave({target_url: 'https://a.com/x', is_voice_note: true})).toBe(false);
		expect(isWebSave({target_url: 'https://s3.aws.com/f', is_uploaded_file: true})).toBe(false);
		expect(isWebSave({target_url: 'https://a.com/paper.PDF?dl=1'})).toBe(false);
		expect(isWebSave({target_url: 'mailto:a@b.c'})).toBe(false);
		expect(isWebSave({target_url: null})).toBe(false);
	});
});

describe('measureFrom', () => {
	it('reads the pressed view, or gives null', async () => {
		const e = {currentTarget: {measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(1, 2, 30, 40)}};
		await expect(measureFrom(e)).resolves.toEqual({x: 1, y: 2, width: 30, height: 40});
		await expect(measureFrom(undefined)).resolves.toBeNull();
		await expect(measureFrom({currentTarget: {measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 0, 0, 0)}})).resolves.toBeNull();
	});
});
