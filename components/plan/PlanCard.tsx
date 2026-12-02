import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {Check} from 'lucide-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {formatDay, PlanStatus, PRICE_LABEL, recapSentence, TrialRecap} from '@/lib/plan';
import {openUpgrade} from '@/hooks/usePlanStatus';

const KEPT = ['Smart tags on every save', 'Unlimited asks, in Stacks, ChatGPT and Claude', 'Search by meaning'];
const FREE_KEEPS = 'You keep everything you saved, search, the extension and 20 asks a month.';

function badgeFor(s: PlanStatus): string {
	switch (s.kind) {
		case 'lifetime': return 'Lifetime';
		case 'paid': return 'Be Productive';
		case 'trial': return `Trial · ${s.daysLeft} ${s.daysLeft === 1 ? 'day' : 'days'} left`;
		case 'trial_ended': return 'Free';
		default: return 'Free';
	}
}

function bodyFor(s: PlanStatus): string {
	switch (s.kind) {
		case 'lifetime': return 'Your lifetime plan includes everything in Stacks. Thank you for backing us early.';
		case 'paid': return 'You have smart tags, unlimited asks and search by meaning.';
		case 'trial': return `Everything in Be Productive until ${formatDay(s.endsAt)}. After that: ${FREE_KEEPS.charAt(0).toLowerCase()}${FREE_KEEPS.slice(1)}`;
		case 'trial_ended': return `Your trial ended on ${formatDay(s.endsAt)}. ${FREE_KEEPS}`;
		default: return `You're on the free plan. ${FREE_KEEPS}`;
	}
}

/**
 * The You screen's plan card. Prices and the web checkout link only when canBuy
 * (Android, and iOS in the US: see lib/plan.ts canShowPurchase); elsewhere status only.
 */
export function PlanCard({status, recap, canBuy}: {status: PlanStatus; recap: TrialRecap | null; canBuy: boolean}) {
	const {c, radius, type} = useStacksTheme();
	const upsell = status.kind === 'trial' || status.kind === 'trial_ended' || status.kind === 'free';
	const recapLine = status.kind === 'trial' || status.kind === 'trial_ended' ? recapSentence(recap) : '';
	const notice = status.kind === 'trial';
	return (
		<View style={[styles.card, {backgroundColor: c.surface, borderColor: c.line, borderRadius: radius.lg}]}>
			<View style={styles.head}>
				<Text accessibilityRole="header" style={[type.sectionTitle, {color: c.ink}]}>Your plan</Text>
				<View style={[styles.badge, {backgroundColor: notice ? c.noticeBg : c.line2}]}>
					<Text style={{fontSize: 12, color: notice ? c.noticeFg : c.ink2}}>{badgeFor(status)}</Text>
				</View>
			</View>
			<Text style={[type.body, {color: c.ink2}]}>{bodyFor(status)}</Text>
			{!!recapLine && <Text style={[type.body, {color: c.ink}]}>{recapLine}</Text>}
			{upsell && (
				<View style={{gap: 6}}>
					{KEPT.map(k => (
						<View key={k} style={styles.kept}>
							<Check size={16} color={c.successFg} strokeWidth={2.2} />
							<Text style={{fontSize: 13.5, color: c.ink, flex: 1}}>{k}</Text>
						</View>
					))}
				</View>
			)}
			{upsell && canBuy && (
				<View style={{gap: 8}}>
					<Pressable
						accessibilityRole="link"
						accessibilityLabel={`Keep Be Productive for ${PRICE_LABEL.yearly}, opens checkout in your browser`}
						onPress={() => openUpgrade('yearly')}
						style={({pressed}) => [styles.primary, {backgroundColor: c.brand, opacity: pressed ? 0.85 : 1}]}
					>
						<Text style={{color: c.onBrand, fontSize: 15, fontWeight: '500'}}>
							{status.kind === 'trial' ? `Keep it for ${PRICE_LABEL.yearly}` : `Be Productive for ${PRICE_LABEL.yearly}`}
						</Text>
					</Pressable>
					<Pressable
						accessibilityRole="link"
						accessibilityLabel={`Be Productive for ${PRICE_LABEL.monthly}, opens checkout in your browser`}
						onPress={() => openUpgrade('monthly')}
						style={({pressed}) => [styles.secondary, {borderColor: c.line, opacity: pressed ? 0.7 : 1}]}
					>
						<Text style={{color: c.ink, fontSize: 14.5}}>or {PRICE_LABEL.monthly}</Text>
					</Pressable>
					<Text style={{textAlign: 'center', fontSize: 12, color: c.muted}}>Opens checkout in your browser.</Text>
				</View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	card: {borderWidth: 1, padding: 18, gap: 12},
	head: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8},
	badge: {minHeight: 24, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center'},
	kept: {flexDirection: 'row', gap: 8, alignItems: 'flex-start'},
	primary: {minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center'},
	secondary: {minHeight: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center'},
});
