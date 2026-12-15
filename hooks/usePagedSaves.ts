import {useCallback, useEffect, useRef, useState} from 'react';
import {useApolloClient} from '@apollo/client';
import {isMissingOptionalField, LIST_DOCUMENTS, LIST_DOCUMENTS_BASIC} from '@/lib/library/documents';
import {mergeUnique, readRows, type ListRequest, type RawSave} from '@/lib/library/model';

/** Set once the backend says it lacks heart_count / source_saved_at; the basic documents are used from then on. */
let useBasicDocuments = false;

/** When client-side filters hide most rows, keep loading until this many show (or the list ends). */
const MIN_VISIBLE = 12;
/** ...but never chain more than this many extra pages for one scroll. */
const MAX_CHAINED_PAGES = 6;

type Options = {
	/** Builds the request for a page; null while there is nothing to load (e.g. an empty search). */
	build: ((page: number) => ListRequest) | null;
	/** Changing it starts again from page 1. */
	resetKey: string;
	/** Filters the backend could not apply. */
	keep?: (s: RawSave) => boolean;
	/** True when no later page can pass `keep` (e.g. newest-first list already past a date range). */
	stopAfter?: (last: RawSave | undefined) => boolean;
};

/**
 * One infinite list of saves: page N+1 of the same query when the end scrolls into view,
 * pull-to-refresh starts again from page 1. Uses the Apollo client directly so every list keeps
 * its own pages (no cache merge policies needed).
 */
export function usePagedSaves({build, resetKey, keep, stopAfter}: Options) {
	const client = useApolloClient();
	const [items, setItems] = useState<RawSave[]>([]);
	const [loading, setLoading] = useState(false);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [hasMore, setHasMore] = useState(true);
	/** resetKey of the list that last finished loading a page */
	const [loadedKey, setLoadedKey] = useState<string | null>(null);
	const keyRef = useRef(resetKey);
	keyRef.current = resetKey;

	const generation = useRef(0);
	const pageRef = useRef(0);
	const inFlight = useRef(false);
	const allRows = useRef<RawSave[]>([]);
	const buildRef = useRef(build);
	const keepRef = useRef(keep);
	const stopRef = useRef(stopAfter);
	buildRef.current = build;
	keepRef.current = keep;
	stopRef.current = stopAfter;

	const fetchPage = useCallback(async (page: number) => {
		const b = buildRef.current;
		if (!b) return {rows: [] as RawSave[], hasMore: false};
		const req = b(page);
		const run = (basic: boolean) =>
			client.query({
				query: (basic ? LIST_DOCUMENTS_BASIC : LIST_DOCUMENTS)[req.source],
				variables: req.variables,
				// The hook keeps its own pages, so nothing goes through the normalized cache.
				fetchPolicy: 'no-cache',
			});
		let res;
		try {
			res = await run(useBasicDocuments);
		} catch (e) {
			if (useBasicDocuments || !isMissingOptionalField(e)) throw e;
			useBasicDocuments = true;
			res = await run(true);
		}
		return readRows(req.source, res.data);
	}, [client]);

	/** Loads pages from pageRef + 1 until enough rows pass the filters or the list ends. */
	const loadFrom = useCallback(async (gen: number, replace: boolean) => {
		if (inFlight.current && !replace) return;
		inFlight.current = true;
		setLoading(true);
		setError(null);
		try {
			let more = true;
			let chained = 0;
			let rows = replace ? [] : allRows.current;
			let visible = rows.filter(s => (keepRef.current ? keepRef.current(s) : true)).length;
			const target = visible + MIN_VISIBLE;
			do {
				const page = pageRef.current + 1;
				const res = await fetchPage(page);
				if (gen !== generation.current) return;
				pageRef.current = page;
				rows = mergeUnique(rows, res.rows);
				more = res.hasMore && !(stopRef.current?.(rows[rows.length - 1]) ?? false);
				visible = rows.filter(s => (keepRef.current ? keepRef.current(s) : true)).length;
				chained++;
			} while (more && keepRef.current && visible < target && chained < MAX_CHAINED_PAGES);
			allRows.current = rows;
			setItems(keepRef.current ? rows.filter(keepRef.current) : rows);
			setHasMore(more);
			setLoadedKey(keyRef.current);
		} catch (e) {
			if (gen !== generation.current) return;
			setError(e instanceof Error ? e.message : 'Could not load your saves');
		} finally {
			if (gen === generation.current) {
				inFlight.current = false;
				setLoading(false);
				setRefreshing(false);
			}
		}
	}, [fetchPage]);

	const reset = useCallback((asRefresh: boolean) => {
		generation.current += 1;
		pageRef.current = 0;
		inFlight.current = false;
		if (!asRefresh) {
			allRows.current = [];
			setItems([]);
		}
		setHasMore(true);
		if (!buildRef.current) {
			allRows.current = [];
			setItems([]);
			setHasMore(false);
			setLoading(false);
			setRefreshing(false);
			return;
		}
		if (asRefresh) setRefreshing(true);
		loadFrom(generation.current, true);
	}, [loadFrom]);

	useEffect(() => {
		reset(false);
		// resetKey stands for everything `build` and `keep` depend on
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [resetKey]);

	const loadMore = useCallback(() => {
		if (!hasMore || inFlight.current || !buildRef.current || error) return;
		loadFrom(generation.current, false);
	}, [hasMore, loadFrom, error]);

	const refresh = useCallback(() => reset(true), [reset]);

	/** Try again after an error, from where it stopped. */
	const retry = useCallback(() => {
		setError(null);
		if (pageRef.current === 0) reset(false);
		else loadFrom(generation.current, false);
	}, [reset, loadFrom]);

	return {items, loading, refreshing, error, hasMore, loadedKey, loadMore, refresh, retry};
}
