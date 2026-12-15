import {
	canShowPurchase,
	greeting,
	pickWorthAnotherLook,
	planStatus,
	recapSentence,
	regionFromLocale,
	savedWhen,
	trialCardState,
	trialHeadline,
	upgradeUrl,
} from '../plan';

const now = new Date('2026-12-03T12:00:00Z');
const days = (n: number) => new Date(now.getTime() + n * 86400000).toISOString();

describe('planStatus', () => {
	it('lifetime and paid win over a trial', () => {
		expect(planStatus({is_lifetime_customer: true, trial_ends_at: days(3)}, now)).toEqual({kind: 'lifetime'});
		expect(planStatus({active_subscriptions: [{status: 'paid'}], trial_ends_at: days(3)}, now)).toEqual({kind: 'paid'});
	});
	it('a running trial counts days left; an ended one is trial_ended; none is free', () => {
		expect(planStatus({trial_ends_at: days(2.5)}, now)).toMatchObject({kind: 'trial', daysLeft: 3});
		expect(planStatus({trial_ends_at: days(-1)}, now).kind).toBe('trial_ended');
		expect(planStatus({}, now).kind).toBe('free');
		expect(planStatus(null, now).kind).toBe('free');
	});
	it('ignores cancelled or failed subscriptions', () => {
		expect(planStatus({active_subscriptions: [{status: 'cancelled'}], trial_ends_at: days(3)}, now).kind).toBe('trial');
	});
});

describe('trialCardState', () => {
	it('shows in the last 7 days and the 14 days after', () => {
		expect(trialCardState({trial_ends_at: days(10)}, now)).toBeNull();
		expect(trialCardState({trial_ends_at: days(7)}, now)?.phase).toBe('ending');
		expect(trialCardState({trial_ends_at: days(-14)}, now)?.phase).toBe('ended');
		expect(trialCardState({trial_ends_at: days(-15)}, now)).toBeNull();
	});
	it('never for payers, lifetime customers or people without a trial', () => {
		expect(trialCardState({trial_ends_at: days(2), is_lifetime_customer: true}, now)).toBeNull();
		expect(trialCardState({trial_ends_at: days(2), active_subscriptions: [{status: 'paid'}]}, now)).toBeNull();
		expect(trialCardState({}, now)).toBeNull();
	});
	it('headline names the end day, or says it ended', () => {
		const ending = trialCardState({trial_ends_at: '2026-12-10T12:00:00Z'}, now)!;
		expect(trialHeadline(ending)).toBe('Your trial ends Thursday, December 10');
		expect(trialHeadline({phase: 'ended', endsAt: now})).toBe('Your trial ended');
	});
});

describe('recapSentence', () => {
	it('only the parts that happened', () => {
		expect(recapSentence({saves: 58, smart_tagged: 40, asks: 9, library_total: 300})).toBe(
			'You saved 58 things. Smart tags organised 40 of them. You asked 9 questions.',
		);
		expect(recapSentence({saves: 1, smart_tagged: 0, asks: 0, library_total: 1})).toBe('You saved 1 thing.');
		expect(recapSentence({saves: 0, smart_tagged: 0, asks: 0, library_total: 0})).toBe('');
		expect(recapSentence(null)).toBe('');
	});
});

describe('upgrade link gating', () => {
	it('Android always; iOS only for a US region; elsewhere never', () => {
		expect(canShowPurchase('android', 'DE')).toBe(true);
		expect(canShowPurchase('ios', 'US')).toBe(true);
		expect(canShowPurchase('ios', 'us')).toBe(true);
		expect(canShowPurchase('ios', 'IN')).toBe(false);
		expect(canShowPurchase('ios', null)).toBe(false);
		expect(canShowPurchase('web', 'US')).toBe(false);
	});
	it('reads the region from a locale', () => {
		expect(regionFromLocale('en-US')).toBe('US');
		expect(regionFromLocale('en_GB')).toBe('GB');
		expect(regionFromLocale('zh-Hant-TW')).toBe('TW');
		expect(regionFromLocale('es-419')).toBe('419');
		expect(regionFromLocale('en')).toBeNull();
		expect(regionFromLocale(undefined)).toBeNull();
	});
	it('links to the web upgrade page with the plan preselected', () => {
		expect(upgradeUrl('yearly')).toBe('https://app.betterstacks.com/upgrade?plan=be_productive_yearly&utm_source=mobile');
		expect(upgradeUrl('monthly')).toContain('plan=be_productive_monthly');
	});
});

describe('pickWorthAnotherLook', () => {
	const saves = [
		{id: 1, created_at: days(-1)},
		{id: 2, created_at: days(-40)},
		{id: 3, created_at: days(-90)},
		{id: 4, created_at: days(-400)},
		{id: 5, created_at: null},
	];
	it('picks only saves older than 30 days, at most count', () => {
		const picks = pickWorthAnotherLook(saves, now, 2);
		expect(picks).toHaveLength(2);
		picks.forEach(p => expect([2, 3, 4]).toContain(p.id));
	});
	it('same picks all day, and handles empty input', () => {
		const later = new Date(now.getTime() + 3 * 3600000);
		expect(pickWorthAnotherLook(saves, later, 2)).toEqual(pickWorthAnotherLook(saves, now, 2));
		expect(pickWorthAnotherLook([], now)).toEqual([]);
		expect(pickWorthAnotherLook(undefined, now)).toEqual([]);
	});
});

describe('captions', () => {
	it('savedWhen', () => {
		expect(savedWhen(days(0), now)).toBe('today');
		expect(savedWhen(days(-1), now)).toBe('yesterday');
		expect(savedWhen(days(-3), now)).toBe('3 days ago');
		expect(savedWhen('2026-03-04T10:00:00Z', now)).toBe('in March');
		expect(savedWhen('2025-06-01T10:00:00Z', now)).toBe('last year');
	});
	it('greeting uses the first name', () => {
		expect(greeting(new Date(2026, 11, 3, 9), 'Sam Rivera')).toBe('Good morning, Sam');
		expect(greeting(new Date(2026, 11, 3, 20), null)).toBe('Good evening');
	});
});
