/** Small pure helpers for showing saves on Home (tested in lib/__tests__/saves.test.ts). */

export type SaveKind = 'x' | 'youtube' | 'linkedin' | 'web';

export function saveKind(url: string | null | undefined): SaveKind {
	const host = hostOf(url);
	if (!host) return 'web';
	if (host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com')) return 'x';
	if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com')) return 'youtube';
	if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) return 'linkedin';
	return 'web';
}

export function hostOf(url: string | null | undefined): string | null {
	if (!url) return null;
	const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(url.trim());
	return m ? m[1].toLowerCase().replace(/^www\./, '') : null;
}

/** "X post", "YouTube", "LinkedIn post", or the site's host. */
export function sourceLabel(url: string | null | undefined): string {
	switch (saveKind(url)) {
		case 'x': return 'X post';
		case 'youtube': return 'YouTube';
		case 'linkedin': return 'LinkedIn post';
		default: return hostOf(url) ?? 'Saved';
	}
}

export function displayTitle(s: {title?: string | null; target_url?: string | null}): string {
	const t = (s.title ?? '').trim();
	return t || hostOf(s.target_url) || 'Untitled';
}
