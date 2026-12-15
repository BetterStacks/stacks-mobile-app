/**
 * "Hide from Recall" (decisions/0019): sites, tags and collections the user keeps out of Recall.
 * Pure; tested in lib/__tests__/recall.test.ts.
 */
import {hostOf} from '../saves';

export type RecallExclusionKind = 'collection' | 'tag' | 'domain';
export type RecallExclusion = {kind: string; value: string};

/** The site to exclude for a save: the API's domain when it gives one, else the URL's host; never for notes, pages or files. */
export function recallDomain(s: {domain?: string | null; target_url?: string | null}): string | null {
	const fromDomain = (s.domain ?? '').trim().toLowerCase().replace(/^www\./, '');
	if (fromDomain && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(fromDomain)) return fromDomain;
	const url = (s.target_url ?? '').trim();
	if (!/^https?:\/\//i.test(url)) return null;
	const host = hostOf(url);
	return host && host.includes('.') ? host : null;
}

/** The exclusions list when the backend supports it; null when the query failed or the field is missing. */
export function supportedExclusions(data: {recall_exclusions?: unknown} | null | undefined): RecallExclusion[] | null {
	const list = data?.recall_exclusions;
	if (!Array.isArray(list)) return null;
	return list.filter((e): e is RecallExclusion => !!e && typeof e.kind === 'string' && typeof e.value === 'string');
}

export function isExcluded(list: RecallExclusion[] | null | undefined, kind: RecallExclusionKind, value: string): boolean {
	const v = value.trim().toLowerCase();
	return (list ?? []).some(e => e.kind === kind && e.value.trim().toLowerCase().replace(kind === 'domain' ? /^www\./ : /^$/, '') === v);
}

/** The more-sheet row's label for a site. */
export function domainExclusionLabel(excluded: boolean): string {
	return excluded ? 'Show this site in Recall again' : "Don't show this site in Recall";
}
