/** The You screen's pure parts: the public page's address and its one-line description. */
export const WEB_ORIGIN = 'https://betterstacks.com';
export const ACCOUNT_SETTINGS_URL = 'https://app.betterstacks.com/settings/account';

/** The user's public page, or null before they have a handle. Same address as the web app's. */
export function publicProfileUrl(slug: string | null | undefined): string | null {
	const s = (slug ?? '').trim();
	return s ? `${WEB_ORIGIN}/user/${encodeURIComponent(s)}` : null;
}

/** An address as people write it: no https://. */
export const shownUrl = (url: string) => url.replace(/^https?:\/\//, '');

type CollectionRow = {public_visible?: boolean | null; owner?: boolean | null};

/** How many of the user's own collections are public; null while the list hasn't loaded. */
export function publicCount(collections: CollectionRow[] | null | undefined): number | null {
	if (!collections) return null;
	return collections.filter(c => c.public_visible && c.owner !== false).length;
}

export function publicPageLine(count: number | null): string {
	if (count === null) return 'Anyone with the link can see the collections you made public.';
	if (count === 0) return 'Nothing on it yet. Make a collection public and it shows here.';
	return `Shows your ${count} public ${count === 1 ? 'collection' : 'collections'}. Everything else stays private.`;
}
