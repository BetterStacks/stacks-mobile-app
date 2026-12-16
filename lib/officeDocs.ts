/**
 * Office documents (Word, PowerPoint, Excel, CSV) open in the in-app document viewer
 * (app/file/[id].tsx), which shows the dashboard's phone viewer (/file) in a WebView.
 * Pure helpers, tested in lib/__tests__/officeDocs.test.ts.
 */
import {PAGE_EDITOR_ORIGIN} from './pageEditor';

export type OfficeKind = 'word' | 'slides' | 'sheet';

const EXT_KIND: Record<string, OfficeKind> = {
	docx: 'word',
	doc: 'word',
	pptx: 'slides',
	ppt: 'slides',
	ppsx: 'slides',
	xlsx: 'sheet',
	xls: 'sheet',
	ods: 'sheet',
	csv: 'sheet',
	tsv: 'sheet',
};

const MIME_KIND: Record<string, OfficeKind> = {
	'application/msword': 'word',
	'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'word',
	'application/vnd.ms-powerpoint': 'slides',
	'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'slides',
	'application/vnd.openxmlformats-officedocument.presentationml.slideshow': 'slides',
	'application/vnd.ms-excel': 'sheet',
	'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'sheet',
	'application/vnd.oasis.opendocument.spreadsheet': 'sheet',
	'text/csv': 'sheet',
	'text/tab-separated-values': 'sheet',
};

/** The office kind of one file name, address or MIME type; null for anything else (PDFs, images, web pages). */
export function officeKindOf(value: string | null | undefined): OfficeKind | null {
	const v = (value ?? '').trim();
	if (!v) return null;
	const mime = MIME_KIND[v.toLowerCase().split(';')[0].trim()];
	if (mime) return mime;
	// the extension at the end of the name or of the address's path (query and fragment ignored)
	const path = v.split(/[?#]/)[0];
	const m = /\.([a-z0-9]{2,5})$/i.exec(path);
	return m ? EXT_KIND[m[1].toLowerCase()] ?? null : null;
}

/** The first office kind among a save's file name, title and file address. */
export function officeKind(...candidates: (string | null | undefined)[]): OfficeKind | null {
	for (const c of candidates) {
		const k = officeKindOf(c);
		if (k) return k;
	}
	return null;
}

/** Uploads only: a saved web link that ends in .docx is not something the viewer can open. */
export function isOfficeUpload(s: {
	is_uploaded_file?: boolean | null;
	title?: string | null;
	target_url?: string | null;
	uploaded_file?: {filename?: string | null; file_url?: string | null} | null;
}): boolean {
	if (!s.is_uploaded_file) return false;
	return officeKind(s.uploaded_file?.filename, s.title, s.uploaded_file?.file_url, s.target_url) !== null;
}

/** The dashboard's phone viewer for one upload; `theme` makes it match the app, as on the page editor. */
export function fileViewerUrl(id: string, token: string, isDark: boolean): string {
	return `${PAGE_EDITOR_ORIGIN}/file?itemId=${encodeURIComponent(id)}&gqlToken=${encodeURIComponent(token)}&theme=${isDark ? 'dark' : 'light'}`;
}

/** The document viewer screen for a save (its repository link id); title shows in the header before the save loads. */
export function fileRoute(id: string | number, title?: string | null) {
	return {
		pathname: '/file/[id]' as const,
		params: title ? {id: String(id), title} : {id: String(id)},
	};
}
