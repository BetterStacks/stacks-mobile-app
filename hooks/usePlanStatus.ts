import {useQuery} from '@apollo/client';
import {Linking, Platform} from 'react-native';
import {QUERY_PLAN_STATUS, QUERY_TRIAL_RECAP} from '@/lib/api/graphql/queries';
import {canShowPurchase, Interval, planStatus, PlanUser, regionFromLocale, TrialRecap, trialCardState, upgradeUrl} from '@/lib/plan';

/** Device region from the locale (proxy for the App Store storefront; see lib/plan.ts canShowPurchase). */
export function deviceRegion(): string | null {
	try {
		return regionFromLocale(Intl.DateTimeFormat().resolvedOptions().locale);
	} catch {
		return null;
	}
}

export function usePlanStatus() {
	const {data, loading} = useQuery<{user: PlanUser & {id: string; name?: string | null}}>(QUERY_PLAN_STATUS, {
		fetchPolicy: 'cache-and-network',
	});
	const user = data?.user ?? null;
	const now = new Date();
	const status = planStatus(user, now);
	const card = trialCardState(user, now);
	const hadTrial = !!user?.trial_ends_at;
	const recapQ = useQuery<{user: {id: string; trial_recap: TrialRecap | null}}>(QUERY_TRIAL_RECAP, {
		skip: !hadTrial,
		errorPolicy: 'all',
		fetchPolicy: 'cache-and-network',
	});
	return {
		user,
		loading,
		status,
		card,
		recap: recapQ.error ? null : recapQ.data?.user?.trial_recap ?? null,
		canBuy: canShowPurchase(Platform.OS, deviceRegion()),
	};
}

export const openUpgrade = (interval: Interval) => Linking.openURL(upgradeUrl(interval));
