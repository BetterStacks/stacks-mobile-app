/**
 * Pure helpers for the save detail screen (app/save/[id].tsx), tested in
 * lib/__tests__/saveDetail.test.ts.
 */
import {savedWhen} from './plan';
import {sourceLabel} from './saves';

export type DetailCollection = {id: string; name?: string | null; title?: string | null};

export type SaveDetail = {
	id: string;
	title?: string | null;
	target_url?: string | null;
	description?: string | null;
	notes?: string | null;
	summary?: string | null;
	tags?: string[] | null;
	read_time?: string | null;
	domain?: string | null;
	created_at?: string | null;
	source_saved_at?: string | null;
	heart_count?: number | null;
	can_edit?: boolean | null;
	user?: {id: string} | null;
	image_url?: string | null;
	link_content?: string | null;
	extracted_text?: string | null;
	collections?: DetailCollection[] | null;
	is_user_page?: boolean | null;
	user_page?: {id: string; content?: string | null} | null;
	is_quick_note?: boolean | null;
	quick_note?: {id: string; content?: string | null} | null;
	is_voice_note?: boolean | null;
	voice_note?: {id: string; file_url?: string | null} | null;
	is_uploaded_file?: boolean | null;
	uploaded_file?: {id: string; file_url?: string | null; filename?: string | null; category?: string | null} | null;
};

/** The date to show: when it was saved on its source (an import that knows it), else when it came into Stacks. */
export function pickSavedAt(s: {source_saved_at?: string | null; created_at?: string | null}): string | null {
	const valid = (v?: string | null) => !!v && !Number.isNaN(new Date(v).getTime());
	if (valid(s.source_saved_at)) return s.source_saved_at!;
	if (valid(s.created_at)) return s.created_at!;
	return null;
}

/** "8 min read" from the API's read_time ("8", "8 min", "8 min read"); null when unknown or zero. */
export function readTimeLabel(readTime: string | null | undefined): string | null {
	const t = (readTime ?? '').trim();
	if (!t) return null;
	const n = /^(\d+)(\s*(min|mins|minutes?)?(\s*read)?)?$/i.exec(t);
	if (n) return Number(n[1]) > 0 ? `${Number(n[1])} min read` : null;
	return t;
}

/** What kind of save this is, which decides the body and what "Open original" does. */
export type DetailKind = 'page' | 'quick_note' | 'voice_note' | 'file' | 'link';

export function detailKind(s: SaveDetail): DetailKind {
	if (s.is_user_page) return 'page';
	if (s.is_quick_note) return 'quick_note';
	if (s.is_voice_note) return 'voice_note';
	if (s.is_uploaded_file) return 'file';
	return 'link';
}

/** Meta line: "example.com · 8 min read · saved today". */
export function metaLine(s: SaveDetail, now: Date = new Date()): string {
	const kind = detailKind(s);
	const source =
		kind === 'page' ? 'Page' :
		kind === 'quick_note' ? 'Note' :
		kind === 'voice_note' ? 'Voice note' :
		kind === 'file' ? (s.uploaded_file?.filename?.trim() || 'File') :
		(s.domain?.trim().replace(/^www\./, '') || sourceLabel(s.target_url));
	const when = savedWhen(pickSavedAt(s), now);
	return [source, readTimeLabel(s.read_time), when ? `saved ${when}` : null].filter(Boolean).join(' · ');
}

export type Chip = {key: string; label: string; kind: 'collection' | 'tag'; id?: string};

/** Collections first (purple), then tags (teal); blanks and repeats dropped. */
export function buildChips(collections: DetailCollection[] | null | undefined, tags: string[] | null | undefined): Chip[] {
	const out: Chip[] = [];
	const seenC = new Set<string>();
	for (const c of collections ?? []) {
		const label = (c.name ?? c.title ?? '').trim();
		if (!label || seenC.has(c.id)) continue;
		seenC.add(c.id);
		out.push({key: `c:${c.id}`, label, kind: 'collection', id: c.id});
	}
	const seenT = new Set<string>();
	for (const t of tags ?? []) {
		const label = (t ?? '').trim();
		const k = label.toLowerCase();
		if (!label || seenT.has(k)) continue;
		seenT.add(k);
		out.push({key: `t:${k}`, label, kind: 'tag'});
	}
	return out;
}

/** "Why you saved it": the user's note on the save (notes comes back as "" when there is none). */
export function whyNote(s: SaveDetail): string | null {
	if (detailKind(s) === 'quick_note') return null; // the note is the body
	const n = (s.notes ?? '').trim();
	return n || null;
}

/** "In short": the AI summary, when it says more than the title. */
export function inShort(s: SaveDetail): string | null {
	const t = (s.summary ?? '').trim();
	if (!t || t === (s.title ?? '').trim()) return null;
	return t;
}

/**
 * Plain text from a page's stored content: Lexical JSON (collects its text nodes, a paragraph per
 * block) or HTML (tags dropped), else the text as it is.
 */
export function plainText(content: string | null | undefined): string {
	const raw = (content ?? '').trim();
	if (!raw) return '';
	if (raw.startsWith('{') || raw.startsWith('[')) {
		try {
			const json = JSON.parse(raw);
			const blocks: string[] = [];
			const walk = (node: any, acc: string[]) => {
				if (!node || typeof node !== 'object') return;
				if (typeof node.text === 'string') acc.push(node.text);
				const kids = Array.isArray(node) ? node : node.children ?? node.root?.children;
				if (Array.isArray(kids)) for (const k of kids) walk(k, acc);
			};
			const root = json?.root ?? json;
			const top = Array.isArray(root) ? root : root?.children ?? [];
			for (const b of top) {
				const acc: string[] = [];
				walk(b, acc);
				const line = acc.join('').trim();
				if (line) blocks.push(line);
			}
			// Parsed editor data: its text, or nothing for an empty page (never the raw JSON).
			return blocks.join('\n\n');
		} catch {
			// not JSON: fall through
		}
	}
	if (/<[a-z][\s\S]*>/i.test(raw)) {
		return raw
			.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
			.replace(/<\/(p|div|h[1-6]|li|blockquote)>|<br\s*\/?>/gi, '\n')
			.replace(/<[^>]+>/g, '')
			.replace(/&nbsp;/g, ' ')
			.replace(/&amp;/g, '&')
			.replace(/&lt;/g, '<')
			.replace(/&gt;/g, '>')
			.replace(/&quot;/g, '"')
			.replace(/&#39;/g, "'")
			.replace(/[ \t]+\n/g, '\n')
			.replace(/\n{3,}/g, '\n\n')
			.trim();
	}
	return raw;
}

export const BODY_MAX = 4000;

/** Cuts long text at a word boundary and adds an ellipsis. */
export function truncate(text: string, max: number = BODY_MAX): string {
	if (text.length <= max) return text;
	const cut = text.slice(0, max);
	const space = cut.lastIndexOf(' ');
	return `${(space > max * 0.8 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The body under the summary: the note itself, the file's text, the page text, or the description. */
export function bodyText(s: SaveDetail): string | null {
	const kind = detailKind(s);
	let text = '';
	if (kind === 'page') text = plainText(s.user_page?.content);
	else if (kind === 'quick_note') text = plainText(s.quick_note?.content);
	else if (kind === 'file') text = (s.extracted_text ?? '').trim();
	if (!text && kind === 'link') text = (s.link_content ?? '').trim();
	if (!text) text = (s.description ?? '').trim();
	if (!text) return null;
	if (text === inShort(s)) return null;
	return truncate(text);
}

/** What "Open original" opens: the uploaded file or the saved address. Null when there is nothing to open. */
export function originalUrl(s: SaveDetail): string | null {
	const kind = detailKind(s);
	if (kind === 'file') return s.uploaded_file?.file_url || s.target_url || null;
	if (kind === 'voice_note') return s.voice_note?.file_url || null;
	return s.target_url || null;
}

/** True when the address can go to the in-app browser (http/https); anything else goes to Linking. */
export function isWebUrl(url: string | null | undefined): boolean {
	return !!url && /^https?:\/\//i.test(url.trim());
}

/** The address to share or copy: the save's link. Pages and notes have no public address. */
export function shareUrl(s: SaveDetail): string | null {
	const kind = detailKind(s);
	if (kind === 'page' || kind === 'quick_note') return null;
	const url = originalUrl(s);
	return isWebUrl(url) ? url : null;
}

/**
 * Saved page text and document text are Markdown (the scraper and anydoc both write it). Before
 * rendering: resolve relative image and link addresses against the save's own address, drop
 * images that still have no usable address, and turn in-page anchors (footnotes such as
 * "[4](#footnote-6)") into plain text.
 */
export function readerMarkdown(text: string, baseUrl?: string | null): string {
	let origin: URL | null = null;
	try {
		origin = baseUrl ? new URL(baseUrl) : null;
	} catch {
		origin = null;
	}
	const resolve = (href: string): string | null => {
		const h = href.trim();
		if (/^(https?:|mailto:|tel:)/i.test(h)) return h;
		if (h.startsWith('data:')) return null;
		if (!origin) return null;
		try {
			return new URL(h, origin).toString();
		} catch {
			return null;
		}
	};
	return collapseNumberRuns(text)
		.replace(/!\[([^\]]*)\]\(([^)\s]*)(?:\s+"[^"]*")?\)/g, (_, alt: string, href: string) => {
			const url = resolve(href);
			return url ? `![${alt}](${url})` : '';
		})
		.replace(/(?<!!)\[([^\]]*)\]\(#[^)]*\)/g, (_, label: string) => label)
		.replace(/(?<!!)\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, label: string, href: string) => {
			const url = resolve(href);
			return url ? `[${label}](${url})` : label;
		})
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/** Whether the body is Markdown to render (page text and document text) rather than plain text. */
export function bodyIsMarkdown(s: SaveDetail): boolean {
	const kind = detailKind(s);
	return kind === 'link' || kind === 'file';
}

/**
 * Pages sometimes print data as text (an embeddings demo prints a vector of 1,800 numbers). Keep
 * the first three of any run of more than 12 comma-separated numbers and say how many were left out.
 */
export function collapseNumberRuns(text: string): string {
	return text.replace(/(-?\d+(?:\.\d+)?(?:e-?\d+)?\s*,\s*){12,}-?\d+(?:\.\d+)?(?:e-?\d+)?/gi, run => {
		const nums = run.split(',').map(n => n.trim()).filter(Boolean);
		return `${nums.slice(0, 3).join(', ')}, … ${(nums.length - 3).toLocaleString('en-US')} more numbers`;
	});
}
