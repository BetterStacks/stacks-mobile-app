/**
 * The in-app link viewer: web pages open in a card that slides up over the app (the X app's
 * in-app browser), drawn by components/linkViewer/LinkViewerHost.tsx in app/_layout.tsx.
 *
 * Anything can call openLink(); the host subscribes here. Calls made before the host mounts (a
 * reminder tapped on a cold start) wait in a queue. Non-web addresses (mailto:, tel:, app links)
 * go to the system, which is what Linking.openURL did before.
 */
import {Linking} from 'react-native';

export type LinkRequest = {
	url: string;
	/** Shown until the page reports its own title. */
	title?: string | null;
	/** The save this address belongs to, so the card shows it as already saved. */
	saveId?: string | number | null;
};

export type LinkKind = 'web' | 'external' | 'none';

/** http(s) opens in the card; any other scheme goes to the system; empty or junk does nothing. */
export function linkKind(url: string | null | undefined): LinkKind {
	const u = (url ?? '').trim();
	if (!u) return 'none';
	if (/^https?:\/\/[^\s/]+/i.test(u)) return 'web';
	if (/^https?:/i.test(u)) return 'none';
	if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return 'external';
	return 'none';
}

/** "www.example.com/path" -> "example.com". Empty when the address can't be read. */
export function domainOf(url: string | null | undefined): string {
	const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec((url ?? '').trim());
	return m ? m[1].toLowerCase().replace(/^www\./, '') : '';
}

/** Same page for "is this the saved address": ignores scheme, www, a trailing slash and the #fragment. */
export function samePage(a: string | null | undefined, b: string | null | undefined): boolean {
	const norm = (u: string | null | undefined) =>
		(u ?? '')
			.trim()
			.replace(/#.*$/, '')
			.replace(/^https?:\/\//i, '')
			.replace(/^www\./i, '')
			.replace(/\/+$/, '')
			.toLowerCase();
	const x = norm(a);
	return !!x && x === norm(b);
}

/** The page's own title when it has a real one, else the one we were given, else the domain. */
export function pickTitle(pageTitle: string | null | undefined, given: string | null | undefined, url: string): string {
	const t = (pageTitle ?? '').trim();
	// While loading, WebViews report the address (or "about:blank") as the title.
	// (Android reports the address without its scheme while loading.)
	if (t && !samePage(t, url) && !/^https?:\/\//i.test(t) && !/^[\w-]+(\.[\w-]+)+\/\S*$/.test(t) && t !== 'about:blank') return t;
	const g = (given ?? '').trim();
	if (g && !/^https?:\/\//i.test(g)) return g;
	return domainOf(url) || url;
}

/** Navigation inside the card: http(s), about: and data/blob stay; anything else leaves the app. */
export function staysInViewer(url: string): boolean {
	return /^(https?|about|data|blob|file):/i.test(url.trim());
}

type Listener = (req: LinkRequest) => void;
let listener: Listener | null = null;
let queue: LinkRequest[] = [];

/** The host registers itself; queued requests are delivered at once. Returns an unsubscribe. */
export function setLinkViewerListener(l: Listener): () => void {
	listener = l;
	const pending = queue;
	queue = [];
	pending.forEach(r => l(r));
	return () => {
		if (listener === l) listener = null;
	};
}

/**
 * Open an address the way the app should: web pages in the card, other schemes in the system.
 * Returns false when there was nothing to open.
 */
export function openLink(req: LinkRequest): boolean {
	const url = (req.url ?? '').trim();
	const kind = linkKind(url);
	if (kind === 'none') return false;
	if (kind === 'external') {
		Linking.openURL(url).catch(() => {});
		return true;
	}
	const r = {...req, url};
	if (listener) listener(r);
	else queue.push(r);
	return true;
}

/** Test hook. */
export function _resetLinkViewer() {
	listener = null;
	queue = [];
}
