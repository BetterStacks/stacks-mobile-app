import {decodeEntities} from '@/lib/saves';
/**
 * Pure helpers behind the Search and Library tabs (tested in lib/__tests__/library.test.ts).
 *
 * Mirrors the web dashboard's v2 library (dashboard lib/v2/filters.ts, lib/v2/favourites.ts,
 * components/v2/data/hooks.ts):
 * - views: All = links, Inbox = inbox_links, Favourites = links starred: true,
 *   Files = links resourceableType "MediaFile", Pages = link_user_pages
 * - kinds: the smart collections (stacks) with saves, listed through stack(id).links
 * - sorts: the backend's orderBy values (7 = most loved)
 * - "has a note" goes to the backend (withNotes) where it takes it; the date presets and
 *   has-note on stacks and pages are applied to the loaded saves, as on the web.
 *
 * Variables that are not set are left out (not sent as null) so the backend defaults apply,
 * e.g. query defaults to "*". Never send starred: false: the backend reads it as "exclude starred".
 */

export type RawSave = {
	id: string | number;
	title?: string | null;
	target_url?: string | null;
	image_url?: string | null;
	favicon_url?: string | null;
	domain?: string | null;
	created_at?: string | null;
	/** when it was saved on its source (an X bookmark, a pin); only set for imports that know it */
	source_saved_at?: string | null;
	updated_at?: string | null;
	notes?: string | null;
	tags?: string[] | null;
	annotations_count?: number | null;
	is_user_page?: boolean | null;
	user_page?: {id: string | number} | null;
	is_quick_note?: boolean | null;
	is_voice_note?: boolean | null;
	is_uploaded_file?: boolean | null;
	starred?: boolean | null;
	heart_count?: number | null;
};

// ── kinds ────────────────────────────────────────────────────────────────────────────────

export type TileKind = 'article' | 'x' | 'linkedin' | 'video' | 'note' | 'voice' | 'page' | 'pdf' | 'image' | 'file';

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|heic|svg|bmp)(\?|#|$)/i;
const PDF_EXT = /\.pdf(\?|#|$)/i;

export function hostOf(url: string | null | undefined): string | null {
	if (!url) return null;
	const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(url.trim());
	return m ? m[1].toLowerCase().replace(/^www\./, '') : null;
}

function hostIs(host: string, ...domains: string[]): boolean {
	return domains.some(d => host === d || host.endsWith(`.${d}`));
}

/** What a save is, for its tile and the first word of its caption. */
export function tileKind(s: RawSave): TileKind {
	if (s.is_user_page) return 'page';
	if (s.is_quick_note) return 'note';
	if (s.is_voice_note) return 'voice';
	const url = s.target_url ?? '';
	if (s.is_uploaded_file) {
		const name = `${s.title ?? ''}`;
		if (PDF_EXT.test(name) || PDF_EXT.test(url)) return 'pdf';
		if (IMAGE_EXT.test(name) || IMAGE_EXT.test(url)) return 'image';
		return 'file';
	}
	const host = hostOf(url) ?? (s.domain ?? '').toLowerCase().replace(/^www\./, '');
	if (!host) return 'article';
	if (hostIs(host, 'x.com', 'twitter.com')) return 'x';
	if (hostIs(host, 'linkedin.com')) return 'linkedin';
	if (hostIs(host, 'youtube.com', 'youtu.be', 'vimeo.com', 'tiktok.com', 'loom.com')) return 'video';
	return 'article';
}

/** "Article", "X post", "YouTube", "Quick note" ... */
export function kindLabel(s: RawSave): string {
	const kind = tileKind(s);
	switch (kind) {
		case 'x': return 'X post';
		case 'linkedin': return 'LinkedIn';
		case 'video': {
			const host = hostOf(s.target_url) ?? '';
			return hostIs(host, 'youtube.com', 'youtu.be') ? 'YouTube' : 'Video';
		}
		case 'note': return 'Quick note';
		case 'voice': return 'Voice note';
		case 'page': return 'Page';
		case 'pdf': return 'PDF';
		case 'image': return 'Image';
		case 'file': return 'File';
		default: return 'Article';
	}
}

export function displayTitle(s: RawSave): string {
	const t = decodeEntities((s.title ?? '').replace(/\s+/g, ' ').trim());
	if (t) return t;
	const kind = tileKind(s);
	if (kind === 'note') return 'Quick note';
	if (kind === 'page') return 'Untitled page';
	if (kind === 'voice') return 'Voice note';
	return hostOf(s.target_url) || 'Untitled';
}

// ── dates and hearts ─────────────────────────────────────────────────────────────────────

/** The save's date: when it was saved on its source if the backend knows it, else when it came into Stacks. */
export function savedDate(s: RawSave): string | null {
	return s.source_saved_at || s.created_at || null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function parseDate(value: string | null | undefined): Date | null {
	if (!value) return null;
	const d = new Date(value);
	return Number.isFinite(d.getTime()) ? d : null;
}

/** "today", "yesterday", "3 days ago", "last week", "March", "Mar 2024". */
export function shortWhen(value: string | null | undefined, now: Date = new Date()): string {
	const d = parseDate(value);
	if (!d) return '';
	const days = Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS);
	if (days <= 0) return 'today';
	if (days === 1) return 'yesterday';
	if (days < 7) return `${days} days ago`;
	if (days < 14) return 'last week';
	if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString('en-US', {month: 'long'});
	return d.toLocaleDateString('en-US', {month: 'short', year: 'numeric'});
}

/** "Article · March · design": kind, date, first tag. */
export function rowMeta(s: RawSave, now: Date = new Date()): string {
	const tag = (s.tags ?? []).map(t => t.trim()).find(Boolean);
	return [kindLabel(s), shortWhen(savedDate(s), now), tag].filter(Boolean).join(' · ');
}

/** Same tiers as the web (dashboard lib/v2/hearts.ts): 5+ hearts 🔥, 50+ 🔥🔥. */
export function heartFlames(count: number): string {
	if (count >= 50) return '🔥🔥';
	if (count >= 5) return '🔥';
	return '';
}

/** The heart mark on a row, or null when the save has no hearts (or the backend did not say). */
export function heartBadge(count: number | null | undefined): {count: number; flames: string} | null {
	if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) return null;
	const n = Math.round(count);
	return {count: n, flames: heartFlames(n)};
}

// ── views, sorts and filters ─────────────────────────────────────────────────────────────

export const VIEWS = [
	{key: 'all', label: 'All'},
	{key: 'inbox', label: 'Inbox'},
	{key: 'favourites', label: 'Favourites'},
	{key: 'files', label: 'Files'},
	{key: 'pages', label: 'Pages'},
] as const;
export type ViewKey = (typeof VIEWS)[number]['key'];

/** backend orderBy values (QueryType#links: 1 title A–Z, 3 newest, 4 oldest, 6 recently modified, 7 most loved) */
export const SORTS = [
	{key: 'newest', orderBy: 3, label: 'Newest saved'},
	{key: 'oldest', orderBy: 4, label: 'Oldest saved'},
	{key: 'modified', orderBy: 6, label: 'Recently modified'},
	{key: 'az', orderBy: 1, label: 'Title A–Z'},
	{key: 'loved', orderBy: 7, label: 'Most loved'},
] as const;
export type SortKey = (typeof SORTS)[number]['key'];
export const DEFAULT_SORT: SortKey = 'newest';

export function orderByFor(sort: SortKey): number {
	return SORTS.find(s => s.key === sort)?.orderBy ?? 3;
}

/** Pages have no hearts, so "Most loved" is not offered there (the web does the same). */
export function sortsFor(view: ViewKey): (typeof SORTS)[number][] {
	return SORTS.filter(s => !(view === 'pages' && s.key === 'loved'));
}

export const DATE_PRESETS = [
	{key: '7d', label: 'Last 7 days', days: 7},
	{key: '30d', label: 'Last 30 days', days: 30},
	{key: '90d', label: 'Last 3 months', days: 90},
	{key: '365d', label: 'Last 12 months', days: 365},
] as const;
export type DatePresetKey = (typeof DATE_PRESETS)[number]['key'];

export type LibraryFilters = {
	hasNote: boolean;
	date?: DatePresetKey;
};

export const NO_FILTERS: LibraryFilters = {hasNote: false};

export function activeFilterCount(f: LibraryFilters): number {
	return (f.hasNote ? 1 : 0) + (f.date ? 1 : 0);
}

/** Start of the preset's first day (local time), e.g. "Last 7 days" = today and the 6 days before. */
export function presetStart(key: DatePresetKey, now: Date = new Date()): number {
	const days = DATE_PRESETS.find(p => p.key === key)?.days ?? 0;
	return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1)).getTime();
}

export type LibraryScope = {
	view: ViewKey;
	/** a smart collection slug picked in the kind tabs (All view only) */
	stack?: string;
};

/** True when has-note cannot go to the backend for this list (stack and page lists take no withNotes). */
function hasNoteOnClient(scope: LibraryScope): boolean {
	return !!scope.stack || scope.view === 'pages';
}

/** Whether a save passes the filters the backend could not apply. */
export function matchesClientFilters(s: RawSave, f: LibraryFilters, scope: LibraryScope, now: Date = new Date()): boolean {
	if (f.hasNote && hasNoteOnClient(scope) && !(s.notes ?? '').trim()) return false;
	if (f.date) {
		const d = parseDate(savedDate(s));
		if (!d || d.getTime() < presetStart(f.date, now)) return false;
	}
	return true;
}

export function hasClientFilters(f: LibraryFilters, scope: LibraryScope): boolean {
	return !!f.date || (f.hasNote && hasNoteOnClient(scope));
}

/**
 * True when no later page can match: the list is newest-first and the last loaded save is
 * already older than the date preset (lets infinite scroll stop early).
 */
export function pastDateRange(last: RawSave | undefined, f: LibraryFilters, sort: SortKey, now: Date = new Date()): boolean {
	if (!last || !f.date || sort !== 'newest') return false;
	const d = parseDate(savedDate(last));
	return !!d && d.getTime() < presetStart(f.date, now);
}

// ── requests ─────────────────────────────────────────────────────────────────────────────

/** Which GraphQL list a request reads (lib/library/documents.ts has one document per source). */
export type ListSource = 'links' | 'inbox' | 'pages' | 'stack';

export type ListRequest = {source: ListSource; variables: Record<string, unknown>};

export const PER_PAGE = 30;

/** Drops undefined, null and '' so the backend defaults apply. */
export function compact(vars: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(vars)) {
		if (v === undefined || v === null || v === '') continue;
		out[k] = v;
	}
	return out;
}

/** Extra links(...) arguments for a view. Never starred: false (that means "exclude starred"). */
export function viewVariables(view: ViewKey): {starred?: true; resourceableType?: 'MediaFile'} {
	if (view === 'favourites') return {starred: true};
	if (view === 'files') return {resourceableType: 'MediaFile'};
	return {};
}

export function libraryRequest(opts: {
	scope: LibraryScope;
	sort: SortKey;
	filters: LibraryFilters;
	repositoryId?: string | null;
	page: number;
	perPage?: number;
}): ListRequest {
	const {scope, filters, page} = opts;
	const perPage = opts.perPage ?? PER_PAGE;
	const sort = scope.view === 'pages' && opts.sort === 'loved' ? DEFAULT_SORT : opts.sort;
	const common = {page, perPage, orderBy: orderByFor(sort), repositoryId: opts.repositoryId || undefined};
	if (scope.stack) {
		return {source: 'stack', variables: compact({id: scope.stack, ...common})};
	}
	if (scope.view === 'pages') {
		return {source: 'pages', variables: compact(common)};
	}
	const withNotes = filters.hasNote ? true : undefined;
	if (scope.view === 'inbox') {
		return {source: 'inbox', variables: compact({...common, withNotes})};
	}
	return {source: 'links', variables: compact({...common, withNotes, ...viewVariables(scope.view)})};
}

// ── search ───────────────────────────────────────────────────────────────────────────────

/**
 * The kind chips on Search. Notes, Pages and Files narrow by resourceable type, X by domain,
 * Articles and Videos by smart collection (stack links take a query too).
 */
export const SEARCH_SCOPES = [
	{key: 'all', label: 'All'},
	{key: 'articles', label: 'Articles', stack: 'articles'},
	{key: 'x', label: 'X', domain: 'x.com'},
	{key: 'videos', label: 'Videos', stack: 'media'},
	{key: 'notes', label: 'Notes', resourceableType: 'QuickNote'},
	{key: 'pages', label: 'Pages', resourceableType: 'UserPage'},
	{key: 'files', label: 'Files', resourceableType: 'MediaFile'},
] as const;
export type SearchScopeKey = (typeof SEARCH_SCOPES)[number]['key'];

type SearchScope = {key: string; label: string; stack?: string; domain?: string; resourceableType?: string};

function scopeOf(key: SearchScopeKey): SearchScope {
	return (SEARCH_SCOPES as readonly SearchScope[]).find(s => s.key === key) ?? SEARCH_SCOPES[0];
}

/** The search box's text as the backend gets it, or null when there is nothing to search yet. */
export function searchTerm(text: string): string | null {
	const q = text.replace(/\s+/g, ' ').trim();
	return q.length >= 2 ? q : null;
}

export function searchRequest(opts: {scope: SearchScopeKey; query: string; page: number; perPage?: number}): ListRequest {
	const s = scopeOf(opts.scope);
	const base = {query: opts.query, page: opts.page, perPage: opts.perPage ?? PER_PAGE};
	if (s.stack) return {source: 'stack', variables: compact({id: s.stack, ...base})};
	return {source: 'links', variables: compact({...base, domain: s.domain, resourceableType: s.resourceableType})};
}

/** Counts stop here and show as "100+". */
export const COUNT_CAP = 100;

/**
 * One request for every chip's count: an ids-only list per scope, capped at COUNT_CAP. Every user
 * has the ten stacks; if one were missing, stack(id:) is non-null at the root, so the whole result
 * would fail and the chips show without counts.
 */
export function searchCountsDocument(): string {
	const fields = (SEARCH_SCOPES as readonly SearchScope[]).map(s => {
		if (s.stack) return `${s.key}: stack(id: "${s.stack}") { id links(query: $q, page: 1, perPage: $cap) { id } }`;
		const args = ['query: $q', 'page: 1', 'perPage: $cap'];
		if (s.domain) args.push(`domain: "${s.domain}"`);
		if (s.resourceableType) args.push(`resourceableType: "${s.resourceableType}"`);
		return `${s.key}: links(${args.join(', ')}) { id }`;
	});
	return `query SearchKindCounts($q: String!, $cap: Int!) {\n\t${fields.join('\n\t')}\n}`;
}

/** Reads the counts document's result: scope key → number of matches (capped), missing where it failed. */
export function readSearchCounts(data: Record<string, unknown> | null | undefined): Partial<Record<SearchScopeKey, number>> {
	const out: Partial<Record<SearchScopeKey, number>> = {};
	if (!data) return out;
	for (const s of SEARCH_SCOPES as readonly SearchScope[]) {
		const v = data[s.key] as {links?: unknown[]} | unknown[] | null | undefined;
		const list = Array.isArray(v) ? v : v && Array.isArray((v as {links?: unknown[]}).links) ? (v as {links: unknown[]}).links : null;
		if (list) out[s.key as SearchScopeKey] = list.length;
	}
	return out;
}

export function countLabel(n: number | undefined, cap: number = COUNT_CAP): string {
	if (n === undefined) return '';
	return n >= cap ? `${cap}+` : String(n);
}

// ── paging ───────────────────────────────────────────────────────────────────────────────

/** Appends a page, keeping the first copy of each save (the search index can repeat one across pages). */
export function mergeUnique<T extends {id: string | number}>(prev: T[], next: T[]): T[] {
	const seen = new Set(prev.map(s => String(s.id)));
	const out = prev.slice();
	for (const s of next) {
		const id = String(s.id);
		if (seen.has(id)) continue;
		seen.add(id);
		out.push(s);
	}
	return out;
}

/**
 * The rows of a list response. A page can come back a few short (stale index rows are dropped
 * after paging), so there may be more as long as the page was not empty.
 */
export function readRows(source: ListSource, data: unknown): {rows: RawSave[]; hasMore: boolean} {
	const d = (data ?? {}) as Record<string, any>;
	const rows: RawSave[] =
		source === 'links' ? d.links :
		source === 'inbox' ? d.inbox_links :
		source === 'pages' ? d.link_user_pages :
		d.stack?.links;
	const list = Array.isArray(rows) ? rows : [];
	return {rows: list, hasMore: list.length > 0};
}

// ── smart collections (the kind tabs) ────────────────────────────────────────────────────

export type SmartCollection = {id: string | number; name: string; slug: string; links_count: number};

/** The backend's ten stacks in their own order (User::DEFAULT_STACKS), with the web's short labels. */
const STACK_LABELS: Record<string, string> = {
	articles: 'Articles',
	places: 'Places',
	products: 'Products & tools',
	jobs: 'Jobs',
	books: 'Books',
	media: 'Videos & media',
	profiles: 'People & companies',
	stocks: 'Stocks',
	documents: 'Documents',
	others: 'Others',
};
const STACK_ORDER = Object.keys(STACK_LABELS);

export function stackLabel(s: {slug: string; name?: string | null}): string {
	if (STACK_LABELS[s.slug]) return STACK_LABELS[s.slug];
	const name = (s.name || s.slug || '').replace(/[-_]+/g, ' ').trim();
	return name ? name.replace(/\b\w/g, ch => ch.toUpperCase()) : 'Smart collection';
}

/** The kind tabs: stacks with saves (plus the picked one), in the backend's order, then by name. */
export function kindTabs<T extends SmartCollection>(stacks: T[] | null | undefined, active?: string): T[] {
	const rank = (s: T) => {
		const i = STACK_ORDER.indexOf(s.slug);
		return i < 0 ? STACK_ORDER.length : i;
	};
	return (stacks ?? [])
		.filter(s => s.links_count > 0 || s.slug === active)
		.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
