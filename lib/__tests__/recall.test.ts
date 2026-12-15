import {
	cardsFromRecallLinks,
	cardsFromSession,
	FALLBACK_REASON_TEXT,
	isUnknownFieldError,
	normalizeReason,
	reasonLine,
} from '../recall/session';
import {
	actionForSwipe,
	advancesCard,
	appendNote,
	cleanNote,
	exitDirection,
	outcomeFor,
	outcomeOf,
	progressText,
	summaryText,
	tally,
} from '../recall/actions';
import {domainExclusionLabel, isExcluded, recallDomain, supportedExclusions} from '../recall/exclusions';

describe('fallback detection', () => {
	it('spots graphql-ruby and graphql-js unknown-field errors for the field', () => {
		expect(isUnknownFieldError({graphQLErrors: [{message: "Field 'recall_session' doesn't exist on type 'Query'"}]}, 'recall_session')).toBe(true);
		expect(isUnknownFieldError({graphQLErrors: [{message: 'Cannot query field "recall_session" on type "Query".'}]}, 'recall_session')).toBe(true);
		expect(isUnknownFieldError({message: "Field 'recall_session' doesn't exist on type 'Query'"}, 'recall_session')).toBe(true);
	});
	it('reads errors carried on a network error (HTTP 400 with a body)', () => {
		const err = {networkError: {result: {errors: [{message: "Field 'recall_exclusions' doesn't exist on type 'Query'"}]}}};
		expect(isUnknownFieldError(err, 'recall_exclusions')).toBe(true);
		expect(isUnknownFieldError(err, 'recall_session')).toBe(false);
	});
	it('does not fall back on offline or server errors', () => {
		expect(isUnknownFieldError({message: 'Network request failed'}, 'recall_session')).toBe(false);
		expect(isUnknownFieldError({graphQLErrors: [{message: 'Internal server error'}]}, 'recall_session')).toBe(false);
		expect(isUnknownFieldError({graphQLErrors: [{message: "Field 'other' doesn't exist on type 'Query'"}]}, 'recall_session')).toBe(false);
		expect(isUnknownFieldError(null, 'recall_session')).toBe(false);
		expect(isUnknownFieldError(undefined, 'recall_session')).toBe(false);
	});
});

describe('cards', () => {
	it('maps a session and drops broken or repeated cards', () => {
		const cards = cardsFromSession([
			{reason: 'loved', reason_text: 'You hearted this 3 times', link: {id: '1'}},
			{reason: 'related', reason_text: '', link: {id: '2'}},
			{reason: 'on_this_day', reason_text: 'Saved 2 years ago today', link: null},
			{reason: 'mystery', reason_text: null, link: {id: '1'}},
			{reason: 'mystery', reason_text: null, link: {id: '3'}},
		]);
		expect(cards.map(c => c.link.id)).toEqual(['1', '2', '3']);
		expect(cards[0].reasonText).toBe('You hearted this 3 times');
		expect(cards[1].reasonText).toBe("Related to what you've been saving");
		expect(cards[2].reason).toBe('wildcard');
		expect(cards[2].reasonText).toBe(FALLBACK_REASON_TEXT);
		expect(cardsFromSession(null)).toEqual([]);
	});
	it('turns recall_links into wildcard cards, at most size', () => {
		const cards = cardsFromRecallLinks([{id: 'a'}, {id: 'b'}, {id: 'a'}, {id: 'c'}], 2);
		expect(cards).toEqual([
			{reason: 'wildcard', reasonText: 'From your library', link: {id: 'a'}},
			{reason: 'wildcard', reasonText: 'From your library', link: {id: 'b'}},
		]);
	});
});

describe('reason line', () => {
	it('uses the server text, collapsed to one line', () => {
		expect(reasonLine('loved', '  You loved\nthis  ')).toBe('You loved this');
	});
	it('falls back to a default per reason', () => {
		expect(reasonLine('on_this_day', null)).toBe('Saved on this day');
		expect(reasonLine('loved', ' ')).toBe('You loved this');
		expect(reasonLine(undefined, undefined)).toBe('From your library');
		expect(normalizeReason('nope')).toBe('wildcard');
	});
	it('keeps it short', () => {
		const line = reasonLine('related', 'x'.repeat(200));
		expect(line.length).toBeLessThanOrEqual(90);
		expect(line.endsWith('…')).toBe(true);
	});
	it('has no sparkles', () => {
		for (const r of ['loved', 'related', 'on_this_day', 'wildcard']) expect(reasonLine(r, '')).not.toMatch(/✨/);
	});
});

describe('actions from gestures and buttons', () => {
	it('swipe right hearts, swipe left skips', () => {
		expect(actionForSwipe('right')).toBe('heart');
		expect(actionForSwipe('left')).toBe('skip');
		expect(actionForSwipe(1)).toBe('heart');
		expect(actionForSwipe(-1)).toBe('skip');
	});
	it('sends let go and skip off to the left, the rest to the right', () => {
		expect(exitDirection('let_go')).toBe(-1);
		expect(exitDirection('skip')).toBe(-1);
		expect(exitDirection('open')).toBe(1);
		expect(exitDirection('heart')).toBe(1);
	});
	it('moves on after open, ask, let go and skip; stays for a heart or a note', () => {
		expect(['open', 'ask', 'let_go', 'skip'].every(a => advancesCard(a as any))).toBe(true);
		expect(advancesCard('heart')).toBe(false);
		expect(advancesCard('note')).toBe(false);
	});
	it('outcomes', () => {
		expect(outcomeFor('heart')).toBe('kept');
		expect(outcomeFor('note')).toBe('kept');
		expect(outcomeFor('let_go')).toBe('let_go');
		expect(outcomeFor('skip')).toBe('skipped');
		expect(outcomeOf(['heart', 'let_go'])).toBe('let_go');
		expect(outcomeOf(['note', 'skip'])).toBe('kept');
		expect(outcomeOf(['skip'])).toBe('skipped');
		expect(outcomeOf([])).toBe('skipped');
	});
});

describe('summary', () => {
	it('says what you kept and let go', () => {
		expect(summaryText(tally(['kept', 'kept', 'let_go', 'skipped', 'skipped']))).toBe('You kept 2 saves and let go of 1 save, and passed on 2.');
		expect(summaryText({kept: 1, letGo: 0, skipped: 0})).toBe('You kept 1 save.');
		expect(summaryText({kept: 0, letGo: 3, skipped: 0})).toBe('You let go of 3 saves.');
		expect(summaryText({kept: 0, letGo: 0, skipped: 5})).toBe('You looked through 5 saves.');
		expect(summaryText({kept: 0, letGo: 0, skipped: 0})).toBe('Nothing to look back on today.');
	});
	it('never mentions streaks', () => {
		expect(summaryText({kept: 2, letGo: 2, skipped: 1})).not.toMatch(/streak|don't forget|miss/i);
	});
	it('progress', () => {
		expect(progressText(0, 5)).toBe('1 of 5');
		expect(progressText(4, 5)).toBe('5 of 5');
		expect(progressText(7, 3)).toBe('3 of 3');
		expect(progressText(0, 0)).toBe('');
	});
	it('notes', () => {
		expect(cleanNote('  why  ')).toBe('why');
		expect(cleanNote('   ')).toBeNull();
		expect(cleanNote(undefined)).toBeNull();
		expect(appendNote('old', 'new')).toBe('old\nnew');
		expect(appendNote('', 'new')).toBe('new');
	});
});

describe('exclusions', () => {
	it('finds the site of a save', () => {
		expect(recallDomain({target_url: 'https://www.nytimes.com/a'})).toBe('nytimes.com');
		expect(recallDomain({domain: 'WWW.Example.com', target_url: 'https://other.com'})).toBe('example.com');
		expect(recallDomain({target_url: 'stacks://note/1'})).toBeNull();
		expect(recallDomain({target_url: null})).toBeNull();
		expect(recallDomain({target_url: 'http://localhost/x'})).toBeNull();
	});
	it('treats a missing field as unsupported', () => {
		expect(supportedExclusions(undefined)).toBeNull();
		expect(supportedExclusions({})).toBeNull();
		expect(supportedExclusions({recall_exclusions: []})).toEqual([]);
		expect(supportedExclusions({recall_exclusions: [{kind: 'domain', value: 'a.com'}, null]})).toEqual([{kind: 'domain', value: 'a.com'}]);
	});
	it('matches exclusions and labels the row', () => {
		const list = [{kind: 'domain', value: 'www.A.com'}, {kind: 'tag', value: 'work'}];
		expect(isExcluded(list, 'domain', 'a.com')).toBe(true);
		expect(isExcluded(list, 'domain', 'b.com')).toBe(false);
		expect(isExcluded(list, 'tag', 'Work')).toBe(true);
		expect(domainExclusionLabel(false)).toBe("Don't show this site in Recall");
		expect(domainExclusionLabel(true)).toBe('Show this site in Recall again');
	});
});
