import React from 'react';
import {Image, Pressable, StyleSheet, Text, View, type ListViewToken as ViewToken} from 'react-native';
import {useSharedValue} from 'react-native-reanimated';
import {CardLink} from '@/components/cardLink/CardLink';
import {Link} from '@/lib/types/Link';
import {router} from 'expo-router';
import {FileText, Linkedin, PlayCircle} from 'lucide-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {savedWhen} from '@/lib/plan';
import {openSaveOrLink} from '@/lib/navigation/openSave';
import {displayTitle, saveKind, sourceLabel} from '@/lib/saves';

export type HomeSave = {
	id: string;
	title?: string | null;
	target_url?: string | null;
	image_url?: string | null;
	created_at?: string | null;
	is_user_page?: boolean | null;
	user_page?: {id: string} | null;
	heart_count?: number | null;
	is_quick_note?: boolean | null;
	is_voice_note?: boolean | null;
	is_uploaded_file?: boolean | null;
};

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
			onPress={e => openSaveOrLink(router, s, e)}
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

/** Width of a "Worth another look" card; the row scrolls sideways. */
export const WORTH_CARD_WIDTH = 272;

/**
 * One card in "Worth another look": the app's own save card (components/cardLink/CardLink), the
 * same one All links and collections use, at a fixed width so the row can scroll sideways, with
 * the line saying why it came back above it.
 */
export function WorthCard({s, index, reason}: {s: HomeSave; index: number; reason?: string | null}) {
	const {c} = useStacksTheme();
	// CardLink fades cards in as they scroll into a list's view; here every card is on screen.
	const visible = useSharedValue<ViewToken[]>([{item: {id: s.id}, key: String(s.id), index, isViewable: true}]);
	return (
		<View style={{width: WORTH_CARD_WIDTH}}>
			{/* Why Recall brought it back (recall_session's reason_text). */}
			{reason ? (
				<Text numberOfLines={1} style={[styles.reason, {color: c.brandFg}]}>
					{reason}
				</Text>
			) : null}
			<CardLink link={s as unknown as Link} viewableItems={visible} />
		</View>
	);
}

const styles = StyleSheet.create({
	center: {alignItems: 'center', justifyContent: 'center'},
	reason: {fontSize: 12.5, lineHeight: 17, fontWeight: '500', marginBottom: 6, paddingHorizontal: 2},
	row: {flexDirection: 'row', gap: 12, padding: 12, borderWidth: 1},
	rowText: {flex: 1, minWidth: 0, gap: 3, justifyContent: 'center'},
});
