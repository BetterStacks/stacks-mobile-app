/**
 * The in-app link viewer, as in the X app: the web page fills the screen and the tapped save
 * card flies down into a dock at the bottom, over the page; swipe the dock up for the save's
 * detail, close and the card flies back. Drawn by components/linkViewer/LinkViewerHost.tsx in
 * app/_layout.tsx.
 *
 * Anything can call openLink(); the host subscribes here. Calls made before the host mounts (a
 * reminder tapped on a cold start) wait in a queue. Non-web addresses (mailto:, tel:, app links)
 * go to the system, which is what Linking.openURL did before.
 */
import {Linking} from 'react-native';

/** A rectangle in window coordinates (measureInWindow). */
export type Rect = {x: number; y: number; width: number; height: number};

/** What the dock shows for a save. */
export type DockSave = {
	id: string | number;
	title?: string | null;
	image_url?: string | null;
	heart_count?: number | null;
};

export type LinkRequest = {
	url: string;
	/** Shown until the page reports its own title. */
	title?: string | null;
	/** The save this address belongs to, so the card shows it as already saved. */
	saveId?: string | number | null;
	/** The save's card for the dock (title, image, hearts). */
	save?: DockSave | null;
	/** Where the tapped card sits on screen; the dock flies from and back to it. */
	from?: Rect | null;
};

/** Things that open somewhere else: files, media and documents (the file viewer, the system). */
const FILE_EXT = /\.(pdf|docx?|pptx?|xlsx?|csv|rtf|zip|mp3|m4a|wav|aac|ogg|mp4|mov|m4v|webm|png|jpe?g|gif|webp|heic|svg)(\?|#|$)/i;

/**
 * A save whose tap opens its page in the viewer: a web address that isn't a Stacks page, note,
 * voice note, upload or a file link. Everything else keeps opening the detail or file viewer.
 */
export function isWebSave(s: {
	target_url?: string | null;
	is_user_page?: boolean | null;
	user_page?: unknown;
	is_quick_note?: boolean | null;
	is_voice_note?: boolean | null;
	is_uploaded_file?: boolean | null;
}): boolean {
	const url = (s.target_url ?? '').trim();
	if (linkKind(url) !== 'web') return false;
	if (s.is_user_page || s.user_page || s.is_quick_note || s.is_voice_note || s.is_uploaded_file) return false;
	if (/^https?:\/\/(app\.)?betterstacks\.com\/(pages|notes)\//i.test(url)) return false;
	return !FILE_EXT.test(url.split('?')[0]);
}

/** The window rectangle of the view a press event came from, or null. */
export function measureFrom(e: unknown): Promise<Rect | null> {
	const target = (e as {currentTarget?: {measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void}} | null)?.currentTarget;
	return new Promise(resolve => {
		if (!target?.measureInWindow) return resolve(null);
		try {
			target.measureInWindow((x, y, width, height) => resolve(width > 0 && height > 0 ? {x, y, width, height} : null));
		} catch {
			resolve(null);
		}
	});
}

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
