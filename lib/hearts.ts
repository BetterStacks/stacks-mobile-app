/**
 * Hearts on a save (backend decisions/0018 part 3, mutation heart_link), pure so they can be tested.
 * Mirrors the web dashboard's lib/v2/hearts.ts: every tap adds one heart, quick taps go to the
 * server as one call, and the count decides whether the save shows 🔥 (5+) or 🔥🔥 (50+).
 */

export const HEART_MAX = 999;
/** heart_link takes at most this many hearts per call (backend Mutations::Link::HeartLink::MAX_BATCH). */
export const HEART_BATCH_MAX = 20;
/** Quick taps within this window go to the server as one call. */
export const HEART_DEBOUNCE_MS = 600;

export type HeartTier = 0 | 1 | 2;

export function clampHearts(n: number): number {
	if (!Number.isFinite(n)) return 0;
	return Math.min(HEART_MAX, Math.max(0, Math.round(n)));
}

/** 0: none or a few · 1: 5+ (🔥) · 2: 50+ (🔥🔥) */
export function heartTier(count: number): HeartTier {
	if (count >= 50) return 2;
	if (count >= 5) return 1;
	return 0;
}

/** What follows the count: nothing, 🔥 or 🔥🔥. */
export function heartFlames(count: number): string {
	const tier = heartTier(count);
	if (tier === 2) return '🔥🔥';
	if (tier === 1) return '🔥';
	return '';
}

export function heartLabel(count: number): string {
	const n = clampHearts(count);
	return `Heart this save, ${n} heart${n === 1 ? '' : 's'}`;
}

/** A batched delta as heart_link calls: chunks of at most HEART_BATCH_MAX. */
export function heartChunks(delta: number): number[] {
	if (!Number.isFinite(delta) || delta <= 0) return [];
	const out: number[] = [];
	let left = Math.round(delta);
	while (left > 0) {
		const n = Math.min(HEART_BATCH_MAX, left);
		out.push(n);
		left -= n;
	}
	return out;
}

type Timer = ReturnType<typeof setTimeout>;

export type HeartBatcher = {
	/** One tap: adds a heart to the pending batch and (re)starts the debounce. */
	tap: () => void;
	/** Sends whatever is pending now (on leaving the screen). */
	flush: () => Promise<void>;
	/** Hearts tapped but not yet confirmed by the server. */
	pending: () => number;
	cancel: () => void;
};

/**
 * Collects quick taps and sends them as heart_link calls of at most HEART_BATCH_MAX each, in order.
 * send resolves with the server's new count (or null when unknown); onSettled gets it after the
 * last chunk, onError gets the number of hearts that did not go through so the caller can roll back.
 */
export function createHeartBatcher(opts: {
	send: (delta: number) => Promise<number | null>;
	onSettled?: (serverCount: number | null) => void;
	onError?: (lost: number, error: unknown) => void;
	delayMs?: number;
}): HeartBatcher {
	const delay = opts.delayMs ?? HEART_DEBOUNCE_MS;
	let queued = 0;
	let inFlight = 0;
	let timer: Timer | null = null;
	let chain: Promise<void> = Promise.resolve();

	const run = async (delta: number) => {
		let last: number | null = null;
		const chunks = heartChunks(delta);
		for (let i = 0; i < chunks.length; i++) {
			try {
				last = await opts.send(chunks[i]);
				inFlight -= chunks[i];
			} catch (e) {
				const lost = chunks.slice(i).reduce((a, b) => a + b, 0);
				inFlight -= lost;
				opts.onError?.(lost, e);
				return;
			}
		}
		opts.onSettled?.(last);
	};

	const flush = () => {
		if (timer) {
			clearTimeout(timer);
			timer = null;
		}
		if (queued > 0) {
			const delta = queued;
			queued = 0;
			inFlight += delta;
			chain = chain.then(() => run(delta));
		}
		return chain;
	};

	return {
		tap: () => {
			queued += 1;
			if (timer) clearTimeout(timer);
			timer = setTimeout(() => {
				timer = null;
				flush();
			}, delay);
		},
		flush,
		pending: () => queued + inFlight,
		cancel: () => {
			if (timer) clearTimeout(timer);
			timer = null;
			queued = 0;
		},
	};
}
