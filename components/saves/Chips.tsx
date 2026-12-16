import React, {type ReactNode} from 'react';
import {Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Check} from 'lucide-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';

/** A rounded filter chip: filled teal when on, white with a hairline when off (Search.dc.html). */
export function Chip({label, count, on, onPress, icon, accessibilityLabel}: {
	label: string;
	count?: string;
	on?: boolean;
	onPress: () => void;
	icon?: ReactNode;
	accessibilityLabel?: string;
}) {
	const {c, sizes, type} = useStacksTheme();
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityState={{selected: !!on}}
			accessibilityLabel={accessibilityLabel ?? (count ? `${label}, ${count}` : label)}
			onPress={onPress}
			hitSlop={4}
			style={({pressed}) => [
				styles.chip,
				{
					height: sizes.chip,
					borderRadius: sizes.chip / 2,
					backgroundColor: on ? c.brand : c.chipBg,
					borderColor: on ? c.brand : c.line,
					opacity: pressed ? 0.8 : 1,
				},
			]}
		>
			{icon}
			<Text style={[type.chip, {color: on ? c.onBrand : c.ink, fontWeight: on ? '500' : '400'}]}>{label}</Text>
			{count ? <Text style={[type.chip, {color: on ? c.onBrand : c.muted, fontVariant: ['tabular-nums']}]}>{count}</Text> : null}
		</Pressable>
	);
}

/** A sideways-scrolling row of chips, as the web's kind tabs on a phone. */
export function ChipRow({children}: {children: ReactNode}) {
	return (
		<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} keyboardShouldPersistTaps="handled">
			{children}
		</ScrollView>
	);
}

/** A small sheet from the bottom with a title; tapping outside closes it. */
export function BottomSheet({visible, title, onClose, children, footer}: {
	visible: boolean;
	title: string;
	onClose: () => void;
	children: ReactNode;
	footer?: ReactNode;
}) {
	const {c, radius, type} = useStacksTheme();
	const {bottom, top} = useSafeAreaInsets();
	const {height} = useWindowDimensions();
	return (
		<Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
			<Pressable style={[StyleSheet.absoluteFill, {backgroundColor: c.scrim}]} onPress={onClose} accessibilityLabel="Close" />
			{/* At most ~75% of the screen; a long list (many workspaces) scrolls inside it. */}
			<View style={[styles.sheet, {backgroundColor: c.paper, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingBottom: bottom + 16, maxHeight: Math.min(height * 0.75, height - top - 24)}]}>
				<View style={[styles.grabber, {backgroundColor: c.line}]} />
				<Text accessibilityRole="header" style={[type.sectionTitle, {color: c.ink, marginBottom: 8}]}>{title}</Text>
				<ScrollView style={styles.sheetBody} bounces={false} showsVerticalScrollIndicator keyboardShouldPersistTaps="handled">
					{children}
				</ScrollView>
				{footer}
			</View>
		</Modal>
	);
}

/** A choice line inside a sheet, with a check when picked. */
export function SheetOption({label, on, onPress, hint}: {label: string; on: boolean; onPress: () => void; hint?: string}) {
	const {c, type} = useStacksTheme();
	return (
		<Pressable
			accessibilityRole="radio"
			accessibilityState={{checked: on}}
			onPress={onPress}
			style={({pressed}) => [styles.option, {borderBottomColor: c.line2, opacity: pressed ? 0.7 : 1}]}
		>
			<View style={{flex: 1}}>
				<Text style={[type.body, {color: c.ink, fontWeight: on ? '500' : '400'}]}>{label}</Text>
				{hint ? <Text style={[type.meta, {color: c.muted}]}>{hint}</Text> : null}
			</View>
			{on ? <Check size={18} color={c.brandFg} strokeWidth={2} /> : null}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	chip: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, borderWidth: 1},
	chipRow: {gap: 8, paddingRight: 20},
	sheet: {position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 10},
	grabber: {alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: 12},
	sheetBody: {flexGrow: 0, flexShrink: 1},
	option: {flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth},
});
