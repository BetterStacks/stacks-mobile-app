import React from 'react';
import {Pressable, ScrollView, StyleSheet, Text} from 'react-native';
import {router} from 'expo-router';
import {useQuery} from '@apollo/client';
import {Toast} from 'toastify-react-native';
import {Clapperboard, Folder, Highlighter, Link2, MapPin, MessageCircle, Newspaper, NotebookPen, Pin} from 'lucide-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {QUERY_QUICK_LINKS} from '@/lib/api/graphql/queries';
import type {SmartCollection} from '@/lib/library/model';

/**
 * Everything the previous Library (the old home) offered, as one row of shortcuts: collections,
 * quick notes, quick links, highlights, comments, the classic all-links list and its media filter, and the
 * Places / Articles smart collections. Nothing from the old screen is dropped.
 */
export function LibraryShortcuts({stacks}: {stacks: SmartCollection[] | undefined}) {
	const {c, type} = useStacksTheme();
	const {data: quickLinksData} = useQuery(QUERY_QUICK_LINKS);
	const quickLinks = quickLinksData?.quick_links?.length as number | undefined;

	const openStack = (slug: string, title: string) => {
		const stack = stacks?.find(s => s.slug === slug || s.name === slug);
		if (!stack) {
			Toast.warn(`${title} collection not found`);
			return;
		}
		router.push({pathname: '/smart-collections', params: {stackId: String(stack.id), title}} as any);
	};

	const items: {label: string; Icon: typeof Folder; onPress: () => void; count?: number}[] = [
		{label: 'Collections', Icon: Folder, onPress: () => router.push('/dashboard/collections' as any)},
		{label: 'Quick notes', Icon: NotebookPen, onPress: () => router.push('/quick-notes' as any)},
		{label: 'Quick links', Icon: Pin, count: quickLinks, onPress: () => router.push('/quick-links' as any)},
		{
			label: 'Highlights',
			Icon: Highlighter,
			onPress: () => router.push({pathname: '/all-links', params: {withAnnotations: 'true', title: 'Highlights'}} as any),
		},
		{
			label: 'Comments',
			Icon: MessageCircle,
			onPress: () => router.push({pathname: '/all-links', params: {withAnnotations: 'true', title: 'Comments'}} as any),
		},
		{label: 'Places', Icon: MapPin, onPress: () => openStack('places', 'Places')},
		{label: 'Articles', Icon: Newspaper, onPress: () => openStack('articles', 'Articles')},
		{
			label: 'Media',
			Icon: Clapperboard,
			onPress: () => router.push({pathname: '/all-links', params: {title: 'Media', selectedFilter: 'media'}} as any),
		},
		{
			label: 'All links',
			Icon: Link2,
			onPress: () => router.push({pathname: '/all-links', params: {withAnnotations: 'false', withNotes: 'false'}} as any),
		},
	];

	return (
		<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
			{items.map(({label, Icon, onPress, count}) => (
				<Pressable
					key={label}
					accessibilityRole="link"
					accessibilityLabel={count ? `${label}, ${count}` : label}
					onPress={onPress}
					style={({pressed}) => [styles.item, {borderColor: c.line, backgroundColor: pressed ? c.line2 : c.surface}]}
				>
					<Icon size={15} color={c.brandFg} strokeWidth={1.8} />
					<Text style={[type.chip, {color: c.ink}]}>{label}</Text>
					{count ? <Text style={[type.chip, {color: c.muted}]}>{count}</Text> : null}
				</Pressable>
			))}
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	row: {gap: 8, paddingRight: 20},
	item: {flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1},
});
