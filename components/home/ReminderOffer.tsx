import React, {useEffect, useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {Toast} from 'toastify-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {enablePush, markPushOfferSeen, shouldOfferPush} from '@/lib/push';

/** One-time offer on Home, after a few opens: a daily nudge with one save worth another look. */
export function ReminderOffer() {
	const {c, type, radius} = useStacksTheme();
	const [show, setShow] = useState(false);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		let alive = true;
		shouldOfferPush().then(v => alive && setShow(v));
		return () => {
			alive = false;
		};
	}, []);

	if (!show) return null;

	const close = () => {
		setShow(false);
		markPushOfferSeen();
	};

	const turnOn = async () => {
		setBusy(true);
		try {
			const ok = await enablePush();
			Toast.success(ok ? 'Daily reminder is on' : 'Notifications are off for Stacks in Settings');
		} catch {
			Toast.error("Couldn't turn on reminders. Try again from the You tab.");
		} finally {
			setBusy(false);
			close();
		}
	};

	return (
		<View style={[styles.card, {backgroundColor: c.surface, borderColor: c.line, borderRadius: radius.md}]}>
			<Text style={[type.sectionTitle, {color: c.ink}]}>One save a day, back in front of you</Text>
			<Text style={[type.body, {color: c.ink2}]}>
				Get a short reminder each day with something you saved and haven't opened in a while.
			</Text>
			<View style={styles.row}>
				<Pressable
					accessibilityRole="button"
					onPress={turnOn}
					disabled={busy}
					style={[styles.primary, {backgroundColor: c.brand, opacity: busy ? 0.6 : 1}]}
				>
					<Text style={{color: c.onBrand, fontWeight: '500'}}>Remind me daily</Text>
				</Pressable>
				<Pressable accessibilityRole="button" onPress={close} hitSlop={8} style={styles.secondary}>
					<Text style={{color: c.ink2}}>Not now</Text>
				</Pressable>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	card: {padding: 16, gap: 8, borderWidth: 1},
	row: {flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 4},
	primary: {paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20},
	secondary: {paddingVertical: 10},
});
