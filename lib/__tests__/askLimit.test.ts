import {asksLeft, errorCopy, limitCard, parseAskError, resetDay} from '../ask/limit';

const now = new Date('2026-12-15T12:00:00Z');

describe('ask limit', () => {
	it('resets on the 1st of the next UTC month', () => {
		expect(resetDay(now)).toBe('January 1');
		expect(resetDay(new Date('2026-03-31T23:00:00Z'))).toBe('April 1');
	});

	it('reads what is left, or nothing when there is no limit', () => {
		expect(asksLeft({asks_limit: 20, asks_remaining: 2, asks_used_this_month: 18})).toEqual({left: 2, limit: 20});
		expect(asksLeft({asks_limit: 20, asks_used_this_month: 25})).toEqual({left: 0, limit: 20});
		expect(asksLeft({asks_limit: null, asks_remaining: null})).toBeNull();
		expect(asksLeft(null)).toBeNull();
	});

	it('shows the card at 5 or fewer, with the plan only where the app may sell it', () => {
		expect(limitCard({asks_limit: 20, asks_remaining: 6}, {now})).toBeNull();
		expect(limitCard({asks_limit: 20, asks_remaining: 2}, {now, canBuy: true})).toEqual({
			title: '2 of your 20 free asks left this month',
			body: 'They start again on January 1. Be Productive has no limit.',
			showPlan: true,
		});
		expect(limitCard({asks_limit: 20, asks_remaining: 2}, {now, canBuy: false})?.body).toBe('They start again on January 1.');
		expect(limitCard({asks_limit: null}, {now})).toBeNull();
	});

	it('never counts for someone not on the free plan (trial, paid, lifetime)', () => {
		expect(limitCard({asks_limit: 20, asks_remaining: 2}, {now, metered: false})).toBeNull();
		expect(limitCard({asks_limit: 20, asks_remaining: 0}, {now, metered: false})).toBeNull();
		// the route said the limit is reached: that always shows
		expect(limitCard(null, {now, metered: false, reachedLimit: 20})?.title).toBe("You've used your 20 free asks this month");
	});

	it('says the limit is reached from the count or from the route', () => {
		expect(limitCard({asks_limit: 20, asks_remaining: 0}, {now})?.title).toBe("You've used your 20 free asks this month");
		expect(limitCard(null, {now, reachedLimit: 25})?.title).toBe("You've used your 25 free asks this month");
	});
});

describe('ask errors', () => {
	it('parses the route bodies', () => {
		expect(parseAskError('{"error":"ask_limit_reached","limit":20,"used":20,"remaining":0}')).toEqual({kind: 'ask_limit', limit: 20});
		expect(parseAskError('{"error":"byok_required"}')).toEqual({kind: 'byok'});
		expect(parseAskError('{"error":"key_invalid","provider":"openai"}')).toEqual({kind: 'key_invalid', provider: 'openai'});
		expect(parseAskError('{"error":"model_failed","provider":"stacks"}')).toEqual({kind: 'generic'});
		expect(parseAskError('{"error":"unauthorized"}')).toEqual({kind: 'auth'});
		expect(parseAskError('{"error":"network"}')).toEqual({kind: 'network'});
		expect(parseAskError('<html>')).toEqual({kind: 'generic'});
	});

	it('words them', () => {
		expect(errorCopy({kind: 'key_invalid', provider: 'openai'}).text).toContain('OpenAI');
		expect(errorCopy({kind: 'byok'}).action).toBe('settings');
		expect(errorCopy({kind: 'ask_limit'}).action).toBe('none');
		expect(errorCopy({kind: 'generic'}).action).toBe('retry');
	});
});
