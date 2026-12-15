import React, {useState} from 'react';
import {ActivityIndicator, ScrollView, Text, View} from 'react-native';
import {useMutation, useQuery} from '@apollo/client';
import {Check} from 'lucide-react-native';
import {Toast} from 'toastify-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {QUERY_COLLECTION_PICKER} from '@/lib/api/graphql/queries';
import {MUTATION_ADD_LINK_TO_COLLECTION, MUTATION_REMOVE_LINK_FROM_COLLECTION} from '@/lib/api/graphql/mutations';
import {Sheet, SheetRow} from './Sheet';

type PickerCollection = {id: string; title?: string | null; emoji?: string | null};

/**
 * Add the save to a collection or take it out: one tap toggles (add_link_to_collection /
 * remove_link_from_collection), then onChanged refetches the save so its chips follow.
 */
export function CollectionPicker({
	visible,
	onClose,
	linkId,
	selectedIds,
	onChanged,
}: {
	visible: boolean;
	onClose: () => void;
	linkId: string;
	selectedIds: string[];
	onChanged: () => void;
}) {
	const {c, type} = useStacksTheme();
	const {data, loading} = useQuery<{collections: PickerCollection[]}>(QUERY_COLLECTION_PICKER, {
		skip: !visible,
		fetchPolicy: 'cache-and-network',
	});
	const [add] = useMutation(MUTATION_ADD_LINK_TO_COLLECTION);
	const [remove] = useMutation(MUTATION_REMOVE_LINK_FROM_COLLECTION);
	const [busy, setBusy] = useState<string | null>(null);

	const toggle = async (col: PickerCollection) => {
		const inIt = selectedIds.includes(String(col.id));
		setBusy(col.id);
		try {
			await (inIt ? remove : add)({variables: {collection: String(col.id), linkId: String(linkId)}});
			Toast.success(inIt ? `Removed from ${col.title ?? 'collection'}` : `Added to ${col.title ?? 'collection'}`, 'bottom');
			onChanged();
		} catch {
			Toast.error("Couldn't change the collection", 'bottom');
		} finally {
			setBusy(null);
		}
	};

	const collections = data?.collections ?? [];
	return (
		<Sheet visible={visible} onClose={onClose} title="Add to collection">
			{loading && collections.length === 0 ? (
				<ActivityIndicator style={{marginVertical: 24}} color={c.muted} />
			) : collections.length === 0 ? (
				<Text style={[type.body, {color: c.muted, paddingHorizontal: 20, paddingVertical: 16}]}>
					No collections yet. Make one from Library.
				</Text>
			) : (
				<ScrollView style={{maxHeight: 420}}>
					{collections.map(col => {
						const inIt = selectedIds.includes(String(col.id));
						return (
							<SheetRow
								key={col.id}
								label={`${col.emoji ? `${col.emoji} ` : ''}${col.title ?? 'Untitled'}`}
								onPress={() => toggle(col)}
								disabled={busy !== null}
								trailing={
									busy === col.id ? (
										<ActivityIndicator size="small" color={c.muted} />
									) : inIt ? (
										<Check size={20} color={c.brandFg} strokeWidth={2} />
									) : (
										<View style={{width: 20}} />
									)
								}
							/>
						);
					})}
				</ScrollView>
			)}
		</Sheet>
	);
}
