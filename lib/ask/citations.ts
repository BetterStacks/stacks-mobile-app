/**
 * Citations in an answer: the model cites sources as [n] (dashboard lib/v2/askChat.ts). The Ask
 * screen turns each [n] that names a real source into a link the Markdown renderer draws as a
 * numbered chip, and lists the cited sources under the answer as "From your saves".
 * Pure, unit-tested in lib/__tests__/askCitations.test.ts.
 */
import {savedWhen} from '../plan';
import type {AskSource, AskUploadKind} from './stream';

const CITE_PREFIX = '#ask-src-';

/** [n] (for sources that exist) as a Markdown link to #ask-src-n; anything else is left alone. */
export function linkCitations(text: string, count: number): string {
	return text.replace(/\[(\d{1,2})\](?![(:])/g, (whole, digits: string) => {
		const n = Number(digits);
		return n >= 1 && n <= count ? `[${n}](${CITE_PREFIX}${n})` : whole;
	});
}

/** The citation number of a link made by linkCitations, else null. */
export function citationNumber(href: string | null | undefined): number | null {
	const m = /^#ask-src-(\d+)$/.exec(href ?? '');
	return m ? Number(m[1]) : null;
}

/** The sources the answer cites, in number order. Uncited ones were only candidates. */
export function citedSources(text: string, sources: AskSource[]): AskSource[] {
	const cited = new Set<number>();
	const re = /\[(\d{1,2})\]/g;
	for (let m = re.exec(text); m; m = re.exec(text)) cited.add(Number(m[1]));
	return sources.filter(s => cited.has(s.n)).sort((a, b) => a.n - b.n);
}

/** The sources to show under an answer: the cited ones, or (none cited) all of them while it is a short list. */
export function sourcesToShow(text: string, sources: AskSource[] | undefined, max = 3): AskSource[] {
	const list = sources ?? [];
	const cited = citedSources(text, list);
	if (cited.length) return cited;
	return list.length <= max ? list : [];
}

const KIND_LABELS: Record<AskUploadKind, string> = {image: 'Image', video: 'Video', audio: 'Voice note', document: 'File', note: 'Note'};

/** "example.com" from a host or URL; '' when there is none. */
export function hostLabel(host: string | null | undefined, url?: string | null): string {
	let h = (host ?? '').trim();
	if (!h && url) {
		const m = /^https?:\/\/([^/?#]+)/i.exec(url.trim());
		h = m ? m[1] : '';
	}
	return h.replace(/^www\./i, '');
}

/** The line under a source card's title: "Voice note · yesterday", "example.com · in October". */
export function sourceMeta(source: AskSource, now: Date = new Date()): string {
	const what = source.kind ? KIND_LABELS[source.kind] : hostLabel(source.host, source.url);
	const when = savedWhen(source.savedAt, now);
	return [what, when].filter(Boolean).join(' · ');
}
