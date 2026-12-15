/**
 * The add sheet's one box (components/add/QuickAdd.tsx): what the text is.
 * A single link (with or without https://) saves as a link; anything else saves as a quick note.
 */

export type QuickAddKind = {kind: 'link'; url: string} | {kind: 'note'; text: string} | {kind: 'empty'};

const DOMAIN_LIKE = /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:[/?#]\S*)?$/i;

export function classifyQuickAdd(input: string): QuickAddKind {
	const text = input.trim();
	if (!text) return {kind: 'empty'};
	if (/\s/.test(text)) return {kind: 'note', text};
	if (/^https?:\/\/\S+$/i.test(text)) return {kind: 'link', url: text};
	if (DOMAIN_LIKE.test(text)) return {kind: 'link', url: `https://${text}`};
	return {kind: 'note', text};
}

/** A copied link worth offering: http(s) only, shown without the scheme. */
export function clipboardLink(raw: string | null | undefined): {url: string; label: string} | null {
	const text = (raw ?? '').trim();
	if (!/^https?:\/\/\S+$/i.test(text) || text.length > 2048) return null;
	return {url: text, label: text.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')};
}
