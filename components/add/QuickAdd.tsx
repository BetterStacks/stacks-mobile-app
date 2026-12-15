import React, {useEffect, useState} from 'react';
import {ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {useMutation} from '@apollo/client';
import * as Clipboard from 'expo-clipboard';
import {ClipboardPaste, File, Image as ImageIcon, Mic} from 'lucide-react-native';
import {Toast} from 'toastify-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {MUTATION_ADD_LINK, MUTATION_CREATE_QUICK_NOTE} from '@/lib/api/graphql/mutations';
import {classifyQuickAdd} from '@/lib/quickAdd';

const REFETCH = ['QUERY_LATEST_SAVES', 'QUERY_LINKS', 'QUERY_QUICK_NOTES', 'QUERY_STACKS'];

type Props = {
	onPhoto: () => void;
	onFile: () => void;
	onVoice: () => void;
	onPage: () => void;
	onCollection: () => void;
	onDone: () => void;
	/** while a new page is being created */
	creatingPage?: boolean;
};

/**
 * The add (+) sheet: one box (a link saves as a link, words save as a quick note), a one-tap
 * "Save the link you copied", then Photo, File and Voice; New page and Collection under "More".
 * Saves from here carry source "mobile" (decisions/0012).
 */
export function QuickAdd({onPhoto, onFile, onVoice, onPage, onCollection, onDone, creatingPage}: Props) {
	const {c, type, radius} = useStacksTheme();
	const [text, setText] = useState('');
	const [copiedLink, setCopiedLink] = useState(false);
	const [addLink, link] = useMutation(MUTATION_ADD_LINK);
	const [createNote, note] = useMutation(MUTATION_CREATE_QUICK_NOTE);
	const busy = link.loading || note.loading;
	const what = classifyQuickAdd(text);

	// Only asks whether a link is on the clipboard (no paste prompt); it is read on tap.
	useEffect(() => {
		Clipboard.hasUrlAsync()
			.then(has => setCopiedLink(has))
			.catch(() => setCopiedLink(false));
	}, []);

	const saveLink = async (url: string) => {
		await addLink({variables: {target_url: url, source: 'mobile'}, refetchQueries: REFETCH});
		Toast.success('Link saved', 'bottom');
		onDone();
	};

	const save = async () => {
		try {
			if (what.kind === 'link') await saveLink(what.url);
			else if (what.kind === 'note') {
				await createNote({variables: {content: what.text, color: 'default', source: 'mobile'}, refetchQueries: REFETCH});
				Toast.success('Note saved', 'bottom');
				onDone();
			}
		} catch {
			Toast.error(what.kind === 'link' ? "Couldn't save the link" : "Couldn't save the note", 'bottom');
		}
	};

	const saveCopied = async () => {
		try {
			const url = ((await Clipboard.getUrlAsync()) ?? (await Clipboard.getStringAsync()) ?? '').trim();
			const found = classifyQuickAdd(url);
			if (found.kind !== 'link') {
				Toast.error('No link on the clipboard', 'bottom');
				setCopiedLink(false);
				return;
			}
			await saveLink(found.url);
		} catch {
			Toast.error("Couldn't save the link", 'bottom');
		}
	};

	const saveLabel = what.kind === 'link' ? 'Save link' : what.kind === 'note' ? 'Save note' : 'Save';

	return (
		<View style={styles.wrap}>
			<Text accessibilityRole="header" style={[type.sectionTitle, {color: c.ink}]}>Save to Stacks</Text>

			<TextInput
				value={text}
				onChangeText={setText}
				placeholder="Paste a link or write a note…"
				placeholderTextColor={c.muted}
				multiline
				autoFocus={!copiedLink}
				autoCapitalize="sentences"
				accessibilityLabel="Paste a link or write a note"
				style={[styles.box, type.body, {color: c.ink, backgroundColor: c.surface, borderColor: c.line, borderRadius: radius.md}]}
			/>

			{copiedLink && !text && (
				<Pressable
					accessibilityRole="button"
					onPress={saveCopied}
					style={({pressed}) => [styles.copied, {backgroundColor: c.tagBg, borderRadius: radius.md, opacity: pressed ? 0.8 : 1}]}
				>
					<ClipboardPaste size={18} color={c.tagFg} strokeWidth={1.8} />
					<Text style={[type.body, {color: c.tagFg, flex: 1}]}>Save the link you copied</Text>
				</Pressable>
			)}

			<View style={styles.icons}>
				<IconButton label="Photo" onPress={onPhoto} icon={<ImageIcon size={20} color={c.ink} strokeWidth={1.8} />} />
				<IconButton label="File" onPress={onFile} icon={<File size={20} color={c.ink} strokeWidth={1.8} />} />
				<IconButton label="Voice" onPress={onVoice} icon={<Mic size={20} color={c.ink} strokeWidth={1.8} />} />
			</View>

			<View style={styles.footer}>
				<View style={styles.more}>
					<Text style={[type.caption, {color: c.muted}]}>More:</Text>
					<Pressable accessibilityRole="button" onPress={onPage} disabled={creatingPage} hitSlop={8}>
						<Text style={[type.caption, {color: c.brandFg}]}>{creatingPage ? 'Creating page…' : 'New page'}</Text>
					</Pressable>
					<Text style={[type.caption, {color: c.muted}]}>·</Text>
					<Pressable accessibilityRole="button" onPress={onCollection} hitSlop={8}>
						<Text style={[type.caption, {color: c.brandFg}]}>Collection</Text>
					</Pressable>
				</View>
				<Pressable
					accessibilityRole="button"
					accessibilityState={{disabled: what.kind === 'empty' || busy}}
					disabled={what.kind === 'empty' || busy}
					onPress={save}
					style={({pressed}) => [
						styles.save,
						{backgroundColor: c.brand, opacity: what.kind === 'empty' ? 0.4 : pressed ? 0.85 : 1},
					]}
				>
					{busy ? <ActivityIndicator color={c.onBrand} /> : <Text style={{color: c.onBrand, fontSize: 15, fontWeight: '500'}}>{saveLabel}</Text>}
				</Pressable>
			</View>
		</View>
	);
}

function IconButton({label, icon, onPress}: {label: string; icon: React.ReactNode; onPress: () => void}) {
	const {c, radius} = useStacksTheme();
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			style={({pressed}) => [styles.iconButton, {borderColor: c.line, backgroundColor: c.surface, borderRadius: radius.md, opacity: pressed ? 0.8 : 1}]}
		>
			{icon}
			<Text style={{fontSize: 13, color: c.ink}}>{label}</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	wrap: {paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 14},
	box: {minHeight: 96, maxHeight: 200, padding: 14, borderWidth: 1, textAlignVertical: 'top'},
	copied: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 46},
	icons: {flexDirection: 'row', gap: 10},
	iconButton: {flex: 1, minHeight: 64, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 4},
	footer: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12},
	more: {flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, flexWrap: 'wrap'},
	save: {minWidth: 112, height: 46, paddingHorizontal: 18, borderRadius: 23, alignItems: 'center', justifyContent: 'center'},
});
