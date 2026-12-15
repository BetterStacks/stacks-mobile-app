/**
 * What a Recall card's taps and swipes mean (decisions/0019), and the "Done for today" summary.
 * Pure; tested in lib/__tests__/recall.test.ts.
 */

export type RecallAction = 'heart' | 'open' | 'ask' | 'note' | 'let_go' | 'skip';

/** What became of a card, for the summary. */
export type RecallOutcome = 'kept' | 'let_go' | 'skipped';

export type SwipeDirection = 'left' | 'right';

/** Swipe right hearts it; swipe left skips it. */
export function actionForSwipe(direction: SwipeDirection | number): RecallAction {
	const right = typeof direction === 'number' ? direction > 0 : direction === 'right';
	return right ? 'heart' : 'skip';
}

/** Which way the card leaves the screen after a button: Let go and Skip go left, everything else right. */
export function exitDirection(action: RecallAction): 1 | -1 {
	return action === 'let_go' || action === 'skip' ? -1 : 1;
}

/** Whether this action finishes the card (moves on to the next). A heart or a note keeps it on screen. */
export function advancesCard(action: RecallAction): boolean {
	return action === 'open' || action === 'ask' || action === 'let_go' || action === 'skip';
}

export function outcomeFor(action: RecallAction): RecallOutcome {
	if (action === 'let_go') return 'let_go';
	if (action === 'skip') return 'skipped';
	return 'kept';
}

/**
 * A card's outcome from everything done to it: letting it go wins over anything else; any heart,
 * open, ask or note keeps it; only skips (or nothing) means skipped.
 */
export function outcomeOf(actions: RecallAction[] | null | undefined): RecallOutcome {
	const list = actions ?? [];
	if (list.includes('let_go')) return 'let_go';
	if (list.some(a => outcomeFor(a) === 'kept')) return 'kept';
	return 'skipped';
}

export type RecallTally = {kept: number; letGo: number; skipped: number};

export function tally(outcomes: RecallOutcome[]): RecallTally {
	return outcomes.reduce<RecallTally>(
		(t, o) => (o === 'kept' ? {...t, kept: t.kept + 1} : o === 'let_go' ? {...t, letGo: t.letGo + 1} : {...t, skipped: t.skipped + 1}),
		{kept: 0, letGo: 0, skipped: 0},
	);
}

const saves = (n: number) => `${n} save${n === 1 ? '' : 's'}`;

/** One plain line for "Done for today". No streaks, no guilt. */
export function summaryText(t: RecallTally): string {
	const parts: string[] = [];
	if (t.kept > 0) parts.push(`kept ${saves(t.kept)}`);
	if (t.letGo > 0) parts.push(`let go of ${saves(t.letGo)}`);
	if (parts.length === 0) {
		const seen = t.skipped;
		return seen > 0 ? `You looked through ${saves(seen)}.` : 'Nothing to look back on today.';
	}
	const line = parts.length === 2 ? `You ${parts[0]} and ${parts[1]}` : `You ${parts[0]}`;
	return t.skipped > 0 ? `${line}, and passed on ${t.skipped}.` : `${line}.`;
}

export const NEXT_TIME_TEXT = 'Next five tomorrow';

/** "2 of 5": the card on screen (1-based) of the cards in this session. */
export function progressText(currentIndex: number, total: number): string {
	if (total <= 0) return '';
	const n = Math.min(Math.max(currentIndex + 1, 1), total);
	return `${n} of ${total}`;
}

/** A note typed on a card: one or more lines, trimmed; empty means nothing to send. */
export function cleanNote(text: string | null | undefined): string | null {
	const t = (text ?? '').replace(/\r\n/g, '\n').trim();
	return t ? t.slice(0, 1000) : null;
}

/** What the card shows after a note was added: the old note with the new line after it. */
export function appendNote(existing: string | null | undefined, line: string): string {
	const old = (existing ?? '').trim();
	return old ? `${old}\n${line}` : line;
}
