import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {useMutation} from '@apollo/client';
import {X} from 'lucide-react-native';
import {Toast} from 'toastify-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {MUTATION_UPDATE_LINK} from '@/lib/api/graphql/mutations';
import {Sheet} from './Sheet';

/**
 * Edit the save's tags: tap a chip to drop it, type to add, Save sends the whole list (update_link
 * tags). Mount it when opening so the draft starts from the save's current tags.
 */
export function TagEditor({visible, onClose, linkId, tags}: {visible: boolean; onClose: () => void; linkId: string; tags: string[]}) {
	const {c, radius} = useStacksTheme();
	const [draft, setDraft] = useState<string[]>(tags);
	const [input, setInput] = useState('');
	const [updateLink, {loading}] = useMutation(MUTATION_UPDATE_LINK);

	const addInput = () => {
		const names = input.split(',').map(t => t.trim()).filter(Boolean);
		if (!names.length) return;
		setDraft(d => {
			const out = [...d];
			for (const n of names) if (!out.some(t => t.toLowerCase() === n.toLowerCase())) out.push(n);
			return out;
		});
		setInput('');
	};

	const save = async () => {
		const pending = input.trim() ? [...draft, ...input.split(',').map(t => t.trim()).filter(Boolean)] : draft;
		try {
			await updateLink({variables: {link_id: String(linkId), tags: pending}});
			Toast.success('Tags saved', 'bottom');
			onClose();
		} catch {
			Toast.error("Couldn't save the tags", 'bottom');
		}
	};

	return (
		<Sheet visible={visible} onClose={onClose} title="Edit tags">
			<View style={{paddingHorizontal: 20, gap: 12}}>
				<View style={styles.chips}>
					{draft.length === 0 && <Text style={{color: c.muted, fontSize: 14}}>No tags yet.</Text>}
					{draft.map(t => (
						<Pressable
							key={t}
							accessibilityRole="button"
							accessibilityLabel={`Remove tag ${t}`}
							onPress={() => setDraft(d => d.filter(x => x !== t))}
							style={[styles.chip, {backgroundColor: c.tagBg, borderRadius: radius.pill}]}
						>
							<Text style={{color: c.tagFg, fontSize: 13}}>{t}</Text>
							<X size={13} color={c.tagFg} strokeWidth={2} />
						</Pressable>
					))}
				</View>
				<TextInput
					value={input}
					onChangeText={setInput}
					onSubmitEditing={addInput}
					blurOnSubmit={false}
					returnKeyType="done"
					autoCapitalize="none"
					placeholder="Add a tag"
					placeholderTextColor={c.muted}
					accessibilityLabel="Add a tag"
					style={[styles.input, {color: c.ink, borderColor: c.line, borderRadius: radius.sm}]}
				/>
				<Pressable
					accessibilityRole="button"
					onPress={save}
					disabled={loading}
					style={[styles.save, {backgroundColor: c.brand, opacity: loading ? 0.6 : 1}]}
				>
					<Text style={{color: c.onBrand, fontSize: 15, fontWeight: '500'}}>{loading ? 'Saving…' : 'Save'}</Text>
				</Pressable>
			</View>
		</Sheet>
	);
}

const styles = StyleSheet.create({
	chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
	chip: {height: 28, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 4},
	input: {borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15},
	save: {height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center'},
});
