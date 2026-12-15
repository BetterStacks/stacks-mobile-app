import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {KEEP_LINE, PRICE_LABEL, recapSentence, TrialCardState, TrialRecap, trialHeadline} from '@/lib/plan';
import {openUpgrade} from '@/hooks/usePlanStatus';

/**
 * The trial's last week and the two weeks after: what it did, and Be Productive in one step
 * (yearly first). Prices and the checkout link only where canBuy (lib/plan.ts canShowPurchase).
 */
export function TrialCard({state, recap, canBuy}: {state: TrialCardState; recap: TrialRecap | null; canBuy: boolean}) {
	const {c, radius, type} = useStacksTheme();
	const line = recapSentence(recap);
	return (
		<View
			accessibilityRole="summary"
			style={[styles.card, {backgroundColor: c.surface, borderColor: c.line, borderRadius: radius.lg}]}
		>
			<Text style={[type.cardTitle, {color: c.ink}]}>{trialHeadline(state)}</Text>
			{!!line && <Text style={[type.body, {color: c.ink}]}>{line}</Text>}
			<Text style={[styles.keep, {color: c.muted}]}>{KEEP_LINE}</Text>
			{canBuy && (
				<View style={styles.row}>
					<Pressable
						accessibilityRole="link"
						accessibilityLabel={`Keep Be Productive for ${PRICE_LABEL.yearly}, opens checkout in your browser`}
						onPress={() => openUpgrade('yearly')}
						style={({pressed}) => [styles.btn, {backgroundColor: c.brand, opacity: pressed ? 0.85 : 1}]}
					>
						<Text style={[styles.btnText, {color: c.onBrand}]}>{PRICE_LABEL.yearly}</Text>
					</Pressable>
					<Pressable
						accessibilityRole="link"
						accessibilityLabel={`Keep Be Productive for ${PRICE_LABEL.monthly}, opens checkout in your browser`}
						onPress={() => openUpgrade('monthly')}
						style={({pressed}) => [styles.btn, styles.outline, {borderColor: c.line, opacity: pressed ? 0.7 : 1}]}
					>
						<Text style={[styles.btnText, {color: c.ink, fontWeight: '400'}]}>{PRICE_LABEL.monthly}</Text>
					</Pressable>
				</View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	card: {borderWidth: 1, padding: 16, gap: 8},
	keep: {fontSize: 13, lineHeight: 19},
	row: {flexDirection: 'row', gap: 8, marginTop: 4},
	btn: {flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center'},
	outline: {borderWidth: 1},
	btnText: {fontSize: 14, fontWeight: '500'},
});
