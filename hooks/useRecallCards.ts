import {useCallback, useEffect, useMemo, useState} from 'react';
import {useApolloClient, useQuery, type WatchQueryFetchPolicy} from '@apollo/client';
import {QUERY_RECALL_LINKS, QUERY_RECALL_SESSION} from '@/lib/api/graphql/queries';
import {MUTATION_RECALL_FEEDBACK} from '@/lib/api/graphql/mutations';
import {cardsFromRecallLinks, cardsFromSession, isUnknownFieldError, RecallCard, RecallMode} from '@/lib/recall/session';
import {RecallAction} from '@/lib/recall/actions';

/**
 * Once the server has said it has no recall_session, the rest of this app run skips straight to
 * recall_links (a new app start, e.g. after an update, asks again).
 */
let sessionUnsupported = false;

type SessionData<L> = {recall_session?: {session_id: string; cards: {reason?: string | null; reason_text?: string | null; link?: L | null}[]} | null};

/**
 * Recall's cards (decisions/0019): the backend's recall_session when it has one, else today's
 * recall_links (random saves, each "From your library") with mode 'fallback', in which no
 * feedback is sent. fallbackPerPage is how many recall_links to fetch in fallback mode.
 */
export function useRecallCards<L extends {id: string}>({
	size,
	fallbackPerPage = size,
	fetchPolicy = 'network-only',
	record = true,
}: {
	size: number;
	/** false for previews (Home): the server records nothing, so loading never pushes saves out of Recall. */
	record?: boolean;
	fallbackPerPage?: number;
	fetchPolicy?: WatchQueryFetchPolicy;
}) {
	const [unsupported, setUnsupported] = useState(sessionUnsupported);

	const session = useQuery<SessionData<L>>(QUERY_RECALL_SESSION, {
		variables: {size, record},
		skip: unsupported,
		fetchPolicy,
		notifyOnNetworkStatusChange: true,
	});

	useEffect(() => {
		if (session.error && isUnknownFieldError(session.error as any, 'recall_session')) {
			sessionUnsupported = true;
			setUnsupported(true);
		}
	}, [session.error]);

	const fallback = useQuery<{recall_links: L[]}>(QUERY_RECALL_LINKS, {
		variables: {perPage: fallbackPerPage, page: 1},
		skip: !unsupported,
		fetchPolicy,
		notifyOnNetworkStatusChange: true,
	});

	const mode: RecallMode = unsupported ? 'fallback' : 'session';
	const sessionId = mode === 'session' ? session.data?.recall_session?.session_id ?? null : null;

	const cards: RecallCard<L>[] = useMemo(
		() =>
			mode === 'session'
				? cardsFromSession<L>(session.data?.recall_session?.cards).slice(0, size)
				: cardsFromRecallLinks<L>(fallback.data?.recall_links, fallbackPerPage),
		[mode, session.data, fallback.data, size, fallbackPerPage],
	);

	const active = mode === 'session' ? session : fallback;
	// An unknown-field error is not shown: the fallback takes over.
	const error = mode === 'session' && session.error && !isUnknownFieldError(session.error as any, 'recall_session') ? session.error : mode === 'fallback' ? fallback.error : undefined;
	const loading = (mode === 'session' && (session.loading || (!!session.error && !error))) || (mode === 'fallback' && fallback.loading);

	const refetch = useCallback(() => active.refetch(), [active]);

	return {mode, sessionId, cards, loading, error, refetch, networkStatus: active.networkStatus};
}

/**
 * Sends what you did with a card (recall_feedback). In fallback mode, or without a session id, it
 * does nothing and resolves null. Failures are quiet: the card has already moved on. On a heart the returned
 * heart_count goes into the cached save, so other screens show it.
 */
export function useRecallFeedback(mode: RecallMode, sessionId: string | null) {
	const client = useApolloClient();
	return useCallback(
		async (link: {id: string; __typename?: string}, action: RecallAction, note?: string): Promise<{ok: boolean; heartCount: number | null} | null> => {
			if (mode !== 'session' || !sessionId) return null;
			try {
				const res = await client.mutate<{recall_feedback?: {ok?: boolean; heart_count?: number | null} | null}>({
					mutation: MUTATION_RECALL_FEEDBACK,
					variables: {session_id: sessionId, link_id: link.id, action, note: note ?? null},
				});
				const heartCount = res.data?.recall_feedback?.heart_count;
				const ref = client.cache.identify(link as any);
				if (ref && typeof heartCount === 'number') {
					client.cache.modify({id: ref, fields: {heart_count: () => heartCount}});
				}
				return {ok: res.data?.recall_feedback?.ok !== false, heartCount: typeof heartCount === 'number' ? heartCount : null};
			} catch {
				return {ok: false, heartCount: null};
			}
		},
		[client, mode, sessionId],
	);
}
