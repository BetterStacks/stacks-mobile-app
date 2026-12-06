/**
 * Plan, trial and upgrade logic for Home's trial card and the You screen. Pure (no React,
 * no storage), so it's unit-tested in lib/__tests__/plan.test.ts.
 *
 * Mirrors the web dashboard (lib/v2/trialEnd.ts): the app trial lasts 30 days and starts on the
 * first ask or the 25th save; trial_ends_at stays set after it ends. Home shows the card in the
 * trial's last 7 days and for 14 days after, to people who don't pay and aren't lifetime customers.
 */

const DAY = 24 * 60 * 60 * 1000;
export const SHOW_BEFORE_END_DAYS = 7;
export const SHOW_AFTER_END_DAYS = 14;

export type PlanUser = {
	plan_tier?: string | null;
	trial_started_at?: string | null;
	trial_ends_at?: string | null;
	is_lifetime_customer?: boolean | null;
	active_subscriptions?: ({status?: string | null; plan?: {name?: string | null} | null} | null)[] | null;
};

export type TrialRecap = {saves: number; smart_tagged: number; asks: number; library_total: number};

export type PlanStatus =
	| {kind: 'lifetime'}
	| {kind: 'paid'}
	| {kind: 'trial'; endsAt: Date; daysLeft: number}
	| {kind: 'trial_ended'; endsAt: Date}
	| {kind: 'free'};

const pays = (u: PlanUser) =>
	(u.active_subscriptions ?? []).some(s => !!s && (s.status == null || s.status === 'paid'));

const parse = (v: string | null | undefined): Date | null => {
	if (!v) return null;
	const d = new Date(v);
	return Number.isNaN(d.getTime()) ? null : d;
};

/** What the You screen shows. */
export function planStatus(u: PlanUser | null | undefined, now: Date = new Date()): PlanStatus {
	if (!u) return {kind: 'free'};
	if (u.is_lifetime_customer) return {kind: 'lifetime'};
	if (pays(u)) return {kind: 'paid'};
	const endsAt = parse(u.trial_ends_at);
	if (endsAt) {
		const left = endsAt.getTime() - now.getTime();
		if (left > 0) return {kind: 'trial', endsAt, daysLeft: Math.ceil(left / DAY)};
		return {kind: 'trial_ended', endsAt};
	}
	return {kind: 'free'};
}

export type TrialCardState = {phase: 'ending' | 'ended'; endsAt: Date};

/** Home's trial card: 'ending' in the last 7 days, 'ended' for 14 days after; null otherwise. */
export function trialCardState(u: PlanUser | null | undefined, now: Date = new Date()): TrialCardState | null {
	const s = planStatus(u, now);
	if (s.kind === 'trial') {
		return s.endsAt.getTime() - now.getTime() <= SHOW_BEFORE_END_DAYS * DAY ? {phase: 'ending', endsAt: s.endsAt} : null;
	}
	if (s.kind === 'trial_ended') {
		return now.getTime() - s.endsAt.getTime() <= SHOW_AFTER_END_DAYS * DAY ? {phase: 'ended', endsAt: s.endsAt} : null;
	}
	return null;
}

export const formatDay = (d: Date) => d.toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'});

export function trialHeadline(state: TrialCardState): string {
	return state.phase === 'ended' ? 'Your trial ended' : `Your trial ends ${formatDay(state.endsAt)}`;
}

const n = (v: number) => v.toLocaleString('en-US');
const plural = (v: number, one: string, many: string) => `${n(v)} ${v === 1 ? one : many}`;

/** What the trial did, only the parts that happened. '' with no recap or nothing to say. */
export function recapSentence(r: TrialRecap | null | undefined): string {
	if (!r) return '';
	const parts: string[] = [];
	if (r.saves > 0) parts.push(`You saved ${plural(r.saves, 'thing', 'things')}.`);
	if (r.smart_tagged > 0) {
		parts.push(
			r.saves > 0 && r.smart_tagged <= r.saves
				? `Smart tags organised ${n(r.smart_tagged)} of them.`
				: `Smart tags organised ${plural(r.smart_tagged, 'save', 'saves')}.`,
		);
	}
	if (r.asks > 0) parts.push(`You asked ${plural(r.asks, 'question', 'questions')}.`);
	return parts.join(' ');
}

export const KEEP_LINE =
	'Be Productive keeps smart tags, unlimited asks and search by meaning. Everything you saved stays yours on the free plan.';

export type Interval = 'monthly' | 'yearly';
export const PRICE_LABEL: Record<Interval, string> = {yearly: '$36 a year', monthly: '$9 a month'};

export function upgradeUrl(interval: Interval): string {
	const plan = interval === 'yearly' ? 'be_productive_yearly' : 'be_productive_monthly';
	return `https://app.betterstacks.com/upgrade?plan=${plan}&utm_source=mobile`;
}

/**
 * Whether the app may show prices and a link to web checkout.
 *
 * Android: yes. iOS: only where Apple allows linking out to web checkout, which today is the US
 * storefront. The App Store storefront isn't readable without a native module, so the device
 * region is the proxy (from the locale, e.g. "en-US" -> "US"). Someone with a US region on a
 * non-US App Store account would see the link; that's the accepted trade-off until a storefront
 * check (StoreKit Storefront.current) is added.
 */
export function canShowPurchase(os: string, region: string | null | undefined): boolean {
	if (os === 'android') return true;
	if (os === 'ios') return (region ?? '').toUpperCase() === 'US';
	return false;
}

/** "en-US" / "en_US" / "en-Latn-US" -> "US"; null when the locale names no region. */
export function regionFromLocale(locale: string | null | undefined): string | null {
	if (!locale) return null;
	const parts = locale.replace(/_/g, '-').split('-');
	for (let i = parts.length - 1; i >= 1; i--) {
		if (/^[A-Za-z]{2}$/.test(parts[i]) || /^\d{3}$/.test(parts[i])) return parts[i].toUpperCase();
	}
	return null;
}

export type SaveLike = {id: string | number; created_at?: string | null};

const hash = (s: string) => {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
};

/**
 * "Worth another look": up to `count` saves older than 30 days, the same picks all day
 * (seeded by the local date), different tomorrow.
 */
export function pickWorthAnotherLook<T extends SaveLike>(saves: T[] | null | undefined, now: Date = new Date(), count = 2): T[] {
	const cutoff = now.getTime() - 30 * DAY;
	const old = (saves ?? []).filter(s => {
		const t = parse(s.created_at ?? null)?.getTime();
		return t != null && t < cutoff;
	});
	const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
	return old
		.map(s => ({s, k: hash(`${day}:${s.id}`)}))
		.sort((a, b) => a.k - b.k)
		.slice(0, count)
		.map(x => x.s);
}

/** "saved this morning" / "yesterday" / "in March" / "last year" style caption. */
export function savedWhen(createdAt: string | null | undefined, now: Date = new Date()): string {
	const d = parse(createdAt);
	if (!d) return '';
	const days = Math.floor((startOfDay(now) - startOfDay(d)) / DAY);
	if (days <= 0) return 'today';
	if (days === 1) return 'yesterday';
	if (days < 7) return `${days} days ago`;
	if (d.getFullYear() === now.getFullYear()) return `in ${d.toLocaleDateString('en-US', {month: 'long'})}`;
	if (d.getFullYear() === now.getFullYear() - 1) return 'last year';
	return `in ${d.getFullYear()}`;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function greeting(now: Date = new Date(), name?: string | null): string {
	const h = now.getHours();
	const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
	const first = (name ?? '').trim().split(/\s+/)[0];
	return first ? `${part}, ${first}` : part;
}
