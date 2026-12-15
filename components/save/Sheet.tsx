import React from 'react';
import {KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useStacksTheme} from '@/constants/stacksTheme';

/** A plain bottom sheet (RN Modal, no native module): a dimmed backdrop that closes it, and a card. */
export function Sheet({visible, onClose, title, children}: {visible: boolean; onClose: () => void; title?: string; children: React.ReactNode}) {
	const {c, radius, type} = useStacksTheme();
	const {bottom} = useSafeAreaInsets();
	return (
		<Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
			<KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
				<Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
				<View
					style={[
						styles.card,
						{backgroundColor: c.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingBottom: Math.max(bottom, 16)},
					]}
				>
					<View style={[styles.grabber, {backgroundColor: c.line}]} />
					{title ? <Text accessibilityRole="header" style={[type.sectionTitle, {color: c.ink, paddingHorizontal: 20, marginBottom: 6}]}>{title}</Text> : null}
					{children}
				</View>
			</KeyboardAvoidingView>
		</Modal>
	);
}

/** One row in a sheet: icon, label, optional trailing element. */
export function SheetRow({
	icon,
	label,
	onPress,
	danger,
	trailing,
	disabled,
}: {
	icon?: React.ReactNode;
	label: string;
	onPress: () => void;
	danger?: boolean;
	trailing?: React.ReactNode;
	disabled?: boolean;
}) {
	const {c} = useStacksTheme();
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{disabled: !!disabled}}
			disabled={disabled}
			onPress={onPress}
			style={({pressed}) => [styles.row, {backgroundColor: pressed ? c.line2 : 'transparent', opacity: disabled ? 0.45 : 1}]}
		>
			{icon ? <View style={styles.icon}>{icon}</View> : null}
			<Text style={{flex: 1, fontSize: 15.5, color: danger ? c.danger : c.ink}} numberOfLines={1}>
				{label}
			</Text>
			{trailing}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	fill: {flex: 1, justifyContent: 'flex-end'},
	backdrop: {position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.35)'},
	card: {paddingTop: 8, maxHeight: '80%'},
	grabber: {alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: 10},
	row: {minHeight: 50, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 14},
	icon: {width: 22, alignItems: 'center'},
});
