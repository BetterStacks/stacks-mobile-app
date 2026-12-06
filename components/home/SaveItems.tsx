import React from 'react';
import {Image, Pressable, StyleSheet, Text, View} from 'react-native';
import {router} from 'expo-router';
import {FileText, Linkedin, PlayCircle} from 'lucide-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {savedWhen} from '@/lib/plan';
import {displayTitle, saveKind, sourceLabel} from '@/lib/saves';

export type HomeSave = {
	id: string;
	title?: string | null;
	target_url?: string | null;
	image_url?: string | null;
	created_at?: string | null;
	is_user_page?: boolean | null;
	user_page?: {id: string} | null;
};

/** Opens a save the way the rest of the app does: a page in the page editor, anything else in the in-app browser. */
export function openSave(s: HomeSave) {
	if (s.is_user_page && s.user_page?.id) {
		router.push(`/dashboard/pages/${s.user_page.id}` as any);
		return;
	}
	if (!s.target_url) return;
	router.push({
		pathname: '/web-view',
		params: {url: encodeURIComponent(s.target_url), title: encodeURIComponent(displayTitle(s))},
	} as any);
}

function Thumb({s, size}: {s: HomeSave; size: {width: number | '100%'; height: number}}) {
	const {c, radius} = useStacksTheme();
	const kind = saveKind(s.target_url);
	const base = [{width: size.width, height: size.height, borderRadius: radius.sm}];
	if (s.image_url) {
		return <Image source={{uri: s.image_url}} style={[...base, {backgroundColor: c.mist}]} resizeMode="cover" accessibilityIgnoresInvertColors />;
	}
	if (kind === 'x') {
		return (
			<View style={[...base, styles.center, {backgroundColor: c.ink}]}>
				<Text style={{color: c.paper, fontSize: 18, fontWeight: '600'}}>X</Text>
			</View>
		);
	}
	const Icon = kind === 'youtube' ? PlayCircle : kind === 'linkedin' ? Linkedin : FileText;
	return (
		<View style={[...base, styles.center, {backgroundColor: c.mist}]}>
			<Icon size={22} color={c.brandFg} strokeWidth={1.8} />
		</View>
	);
}

/** One row in "Came in lately". */
export function SaveRow({s}: {s: HomeSave}) {
	const {c, radius, type} = useStacksTheme();
	const title = displayTitle(s);
	const meta = [sourceLabel(s.target_url), savedWhen(s.created_at)].filter(Boolean).join(' · ');
	return (
		<Pressable
			accessibilityRole="link"
			accessibilityLabel={`${title}, ${meta}`}
			onPress={() => openSave(s)}
			style={({pressed}) => [
				styles.row,
				{backgroundColor: c.surface, borderColor: c.line, borderRadius: radius.md, opacity: pressed ? 0.85 : 1},
			]}
		>
			<Thumb s={s} size={{width: 56, height: 56}} />
			<View style={styles.rowText}>
				<Text numberOfLines={2} style={[type.itemTitle, {color: c.ink}]}>{title}</Text>
				<Text numberOfLines={1} style={[type.caption, {color: c.muted}]}>{meta}</Text>
			</View>
		</Pressable>
	);
}

/** One card in "Worth another look". */
export function WorthCard({s}: {s: HomeSave}) {
	const {c, radius} = useStacksTheme();
	const title = displayTitle(s);
	const meta = [sourceLabel(s.target_url), `saved ${savedWhen(s.created_at)}`].join(' · ');
	return (
		<Pressable
			accessibilityRole="link"
			accessibilityLabel={`${title}, ${meta}`}
			onPress={() => openSave(s)}
			style={({pressed}) => [
				styles.card,
				{backgroundColor: c.surface, borderColor: c.line, borderRadius: radius.md, opacity: pressed ? 0.85 : 1},
			]}
		>
			<Thumb s={s} size={{width: '100%', height: 70}} />
			<Text numberOfLines={2} style={{fontSize: 13, lineHeight: 17, fontWeight: '500', color: c.ink}}>{title}</Text>
			<Text numberOfLines={1} style={{fontSize: 12, color: c.muted}}>{meta}</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	center: {alignItems: 'center', justifyContent: 'center'},
	row: {flexDirection: 'row', gap: 12, padding: 12, borderWidth: 1},
	rowText: {flex: 1, minWidth: 0, gap: 3, justifyContent: 'center'},
	card: {flex: 1, padding: 12, gap: 8, borderWidth: 1},
});
