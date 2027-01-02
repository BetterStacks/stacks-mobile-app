import React from 'react';
import {Linking, Platform, Pressable, Share, StyleSheet, Text, View} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {Copy, ExternalLink, Share as ShareIcon} from 'lucide-react-native';
import {Toast} from 'toastify-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {publicPageLine, shownUrl} from '@/lib/profile';

/** The You screen's public page: its address, what is on it, and Share / Copy / Open. */
export function PublicPageCard({url, name, count}: {url: string; name: string; count: number | null}) {
	const {c, radius, type} = useStacksTheme();

	const share = () => {
		const title = `${name} on Stacks`;
		Share.share(Platform.OS === 'ios' ? {url} : {message: url, title}).catch(() => Toast.error("Couldn't open the share sheet"));
	};
	const copy = async () => {
		try {
			await Clipboard.setStringAsync(url);
			Toast.success('Link copied');
		} catch {
			Toast.error("Couldn't copy the link");
		}
	};
	const open = () => Linking.openURL(url).catch(() => Toast.error("Couldn't open your page"));

	const small = [styles.small, {borderColor: c.line}];
	return (
		<View style={[styles.card, {backgroundColor: c.surface, borderColor: c.line, borderRadius: radius.lg}]}>
			<Text accessibilityRole="header" style={[type.sectionTitle, {color: c.ink}]}>Your public page</Text>
			<Pressable accessibilityRole="link" accessibilityLabel={`Open ${shownUrl(url)}`} onPress={open} hitSlop={6}>
				<Text numberOfLines={1} ellipsizeMode="middle" style={{fontSize: 15, color: c.brandFg, fontWeight: '500'}}>{shownUrl(url)}</Text>
			</Pressable>
			<Text style={[type.body, {color: c.ink2}]}>{publicPageLine(count)}</Text>
			<View style={styles.actions}>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel="Share your public page"
					onPress={share}
					style={({pressed}) => [styles.share, {backgroundColor: c.brand, opacity: pressed ? 0.85 : 1}]}
				>
					<ShareIcon size={17} color={c.onBrand} strokeWidth={2} />
					<Text style={{color: c.onBrand, fontSize: 15, fontWeight: '500'}}>Share</Text>
				</Pressable>
				<Pressable accessibilityRole="button" accessibilityLabel="Copy link" onPress={copy} style={({pressed}) => [small, {opacity: pressed ? 0.6 : 1}]}>
					<Copy size={18} color={c.ink} strokeWidth={1.8} />
				</Pressable>
				<Pressable accessibilityRole="button" accessibilityLabel="Open page" onPress={open} style={({pressed}) => [small, {opacity: pressed ? 0.6 : 1}]}>
					<ExternalLink size={18} color={c.ink} strokeWidth={1.8} />
				</Pressable>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	card: {borderWidth: 1, padding: 18, gap: 10},
	actions: {flexDirection: 'row', gap: 10, marginTop: 4},
	share: {flex: 1, minHeight: 46, borderRadius: 23, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center'},
	small: {width: 46, height: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center', justifyContent: 'center'},
});
