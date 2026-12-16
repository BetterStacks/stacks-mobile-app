import React, {memo} from 'react';
import {Image, Pressable, StyleSheet, Text, View} from 'react-native';
import {useRouter} from 'expo-router';
import {File, FileText, Heart, Image as ImageIcon, Linkedin, Mic, NotebookPen, PlayCircle} from 'lucide-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {openSaveOrDocument} from '@/lib/navigation/openSave';
import {displayTitle, heartBadge, rowMeta, tileKind, type RawSave} from '@/lib/library/model';

/** The square at the start of a row: the save's image, or a tile for its kind (Search.dc.html). */
export function KindTile({s}: {s: RawSave}) {
	const {c, sizes} = useStacksTheme();
	const kind = tileKind(s);
	const box = {width: sizes.tile, height: sizes.tile, borderRadius: sizes.tileRadius};
	const showImage = !!s.image_url && kind !== 'x' && kind !== 'note' && kind !== 'page' && kind !== 'voice';
	if (showImage) {
		return <Image source={{uri: s.image_url!}} style={[box, {backgroundColor: c.mist}]} resizeMode="cover" accessibilityIgnoresInvertColors />;
	}
	if (kind === 'x') {
		return (
			<View style={[box, styles.center, {backgroundColor: c.ink}]}>
				<Text style={{color: c.paper, fontSize: 16, fontWeight: '600'}}>X</Text>
			</View>
		);
	}
	const tone =
		kind === 'video' ? {bg: c.videoBg, fg: c.videoFg, Icon: PlayCircle} :
		kind === 'note' || kind === 'page' ? {bg: c.noteBg, fg: c.noteFg, Icon: kind === 'note' ? NotebookPen : FileText} :
		kind === 'voice' ? {bg: c.noteBg, fg: c.noteFg, Icon: Mic} :
		kind === 'image' ? {bg: c.mist, fg: c.brandFg, Icon: ImageIcon} :
		kind === 'pdf' || kind === 'file' ? {bg: c.mist, fg: c.brandFg, Icon: File} :
		kind === 'linkedin' ? {bg: c.mist, fg: c.brandFg, Icon: Linkedin} :
		null;
	if (!tone) {
		// An article without an image: its site's icon on the mist tile, else the plain tile.
		return (
			<View style={[box, styles.center, {backgroundColor: c.mist}]}>
				{s.favicon_url ? <Image source={{uri: s.favicon_url}} style={{width: 20, height: 20, borderRadius: 4}} /> : null}
			</View>
		);
	}
	const {Icon} = tone;
	return (
		<View style={[box, styles.center, {backgroundColor: tone.bg}]}>
			<Icon size={20} color={tone.fg} strokeWidth={1.8} />
		</View>
	);
}

/** "12 ♥ 🔥" when the save has hearts. */
export function HeartMark({count}: {count: number | null | undefined}) {
	const {c} = useStacksTheme();
	const badge = heartBadge(count);
	if (!badge) return null;
	return (
		<View style={styles.heart} accessibilityLabel={`${badge.count} heart${badge.count === 1 ? '' : 's'}`}>
			<Heart size={12} color={c.brandFg} fill={c.brandFg} strokeWidth={1.8} />
			<Text style={{fontSize: 12, color: c.brandFg, fontVariant: ['tabular-nums']}}>{badge.count}</Text>
			{badge.flames ? <Text style={{fontSize: 12}}>{badge.flames}</Text> : null}
		</View>
	);
}

type Props = {
	s: RawSave;
	/** first and last rows round the shared card's corners */
	first?: boolean;
	last?: boolean;
};

/**
 * One save in a list: tile, title, "kind · date · tag", hearts. Rows sit together in one white card
 * with hairline dividers, as in the mockup. Tapping opens the save's detail screen.
 */
export const SaveListRow = memo(function SaveListRow({s, first, last}: Props) {
	const {c, radius, type} = useStacksTheme();
	const router = useRouter();
	const title = displayTitle(s);
	const meta = rowMeta(s);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`${title}, ${meta}`}
			onPress={() => openSaveOrDocument(router, s)}
			style={({pressed}) => [
				styles.row,
				{
					backgroundColor: pressed ? c.line2 : c.surface,
					borderColor: c.line,
					borderTopWidth: first ? 1 : 0,
					borderBottomWidth: last ? 1 : 0,
					borderTopLeftRadius: first ? radius.lg : 0,
					borderTopRightRadius: first ? radius.lg : 0,
					borderBottomLeftRadius: last ? radius.lg : 0,
					borderBottomRightRadius: last ? radius.lg : 0,
				},
			]}
		>
			<KindTile s={s} />
			<View style={[styles.text, !last && {borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line2}]}>
				<Text numberOfLines={2} style={[type.rowTitle, {color: c.ink}]}>{title}</Text>
				<View style={styles.metaLine}>
					<Text numberOfLines={1} style={[type.meta, {color: c.muted, flexShrink: 1}]}>{meta}</Text>
					<HeartMark count={s.heart_count} />
				</View>
			</View>
		</Pressable>
	);
});

const styles = StyleSheet.create({
	center: {alignItems: 'center', justifyContent: 'center'},
	row: {flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, borderLeftWidth: 1, borderRightWidth: 1},
	text: {flex: 1, minWidth: 0, gap: 3, paddingVertical: 12, paddingRight: 14, justifyContent: 'center', minHeight: 68},
	metaLine: {flexDirection: 'row', alignItems: 'center', gap: 8},
	heart: {flexDirection: 'row', alignItems: 'center', gap: 3},
});
