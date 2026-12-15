import React, {useCallback, useEffect, useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import Animated, {useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming, Easing} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {useApolloClient} from '@apollo/client';
import {Heart} from 'lucide-react-native';
import {Toast} from 'toastify-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {MUTATION_HEART_LINK} from '@/lib/api/graphql/mutations';
import {clampHearts, createHeartBatcher, HEART_MAX, heartFlames, heartLabel} from '@/lib/hearts';

/**
 * Hearts for one save (backend heart_link). The count rises on every tap right away; quick taps go
 * to the server as one batched call (lib/hearts.ts). Each answer writes the new heart_count into
 * the Apollo cache (Link:id), so the shown count is the cached count plus the taps still on their
 * way. Pending hearts are sent when the screen goes away.
 */
export function useHearts(linkId: string, serverCount: number | null | undefined) {
	const client = useApolloClient();
	const [extra, setExtra] = useState(0);
	const [batcher] = useState(() =>
		createHeartBatcher({
			send: async delta => {
				const res = await client.mutate({mutation: MUTATION_HEART_LINK, variables: {link_id: linkId, delta}});
				setExtra(e => Math.max(0, e - delta));
				const n = (res.data as {heart_link?: {heart_count?: number}} | null | undefined)?.heart_link?.heart_count;
				return typeof n === 'number' ? n : null;
			},
			onError: lost => {
				setExtra(e => Math.max(0, e - lost));
				Toast.error("Couldn't save your hearts", 'bottom');
			},
		}),
	);

	// Leaving the screen sends what is still queued.
	useEffect(() => () => void batcher.flush(), [batcher]);

	const count = clampHearts((serverCount ?? 0) + extra);
	const tap = useCallback(() => {
		if (count >= HEART_MAX) return;
		batcher.tap();
		setExtra(e => e + 1);
	}, [batcher, count]);

	return {count, tap};
}

/** The heart with its count, a teal pop on each tap and a small heart that floats up. */
export function HeartButton({count, onTap, size = 21}: {count: number; onTap: () => void; size?: number}) {
	const {c} = useStacksTheme();
	const scale = useSharedValue(1);
	const float = useSharedValue(0);

	const pop = useAnimatedStyle(() => ({transform: [{scale: scale.value}]}));
	const floater = useAnimatedStyle(() => ({
		opacity: float.value === 0 ? 0 : 1 - float.value,
		transform: [{translateY: -28 * float.value}, {scale: 0.7 + 0.5 * float.value}],
	}));

	const press = () => {
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
		scale.set(withSequence(withTiming(1.35, {duration: 90}), withSpring(1, {damping: 8, stiffness: 260})));
		float.set(withSequence(withTiming(0.001, {duration: 0}), withTiming(1, {duration: 650, easing: Easing.out(Easing.quad)})));
		onTap();
	};

	const flames = heartFlames(count);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={heartLabel(count)}
			onPress={press}
			hitSlop={6}
			style={styles.button}
		>
			<View>
				<Animated.View style={[styles.floater, floater]} pointerEvents="none">
					<Heart size={Math.round(size * 0.66)} color={c.brandFg} fill={c.brandFg} strokeWidth={1.8} />
				</Animated.View>
				<Animated.View style={pop}>
					<Heart size={size} color={c.brandFg} fill={count > 0 ? c.brandFg : 'transparent'} strokeWidth={1.8} />
				</Animated.View>
			</View>
			{count > 0 && (
				<Text style={[styles.count, {color: c.brandFg}]}>
					{count}
					{flames ? ` ${flames}` : ''}
				</Text>
			)}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	button: {minWidth: 44, height: 44, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4},
	count: {fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums']},
	floater: {position: 'absolute', left: 3.5, top: 3.5},
});

/** The heart on a save card (components/cardLink/CardLink): same behaviour, smaller. */
export function CardHeart({linkId, serverCount}: {linkId: string; serverCount: number}) {
	const {count, tap} = useHearts(linkId, serverCount);
	return <HeartButton count={count} onTap={tap} size={17} />;
}
