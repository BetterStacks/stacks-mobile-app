import React, {type ComponentRef, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {useIsFocused, useRouter} from 'expo-router';
import {useQuery} from '@apollo/client';
import {ChevronLeft, MessageSquare, Search as SearchIcon, X} from 'lucide-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {SEARCH_COUNTS} from '@/lib/library/documents';
import {COUNT_CAP, countLabel, readSearchCounts, SEARCH_SCOPES, searchRequest, searchTerm, type RawSave, type SearchScopeKey} from '@/lib/library/model';
import {usePagedSaves} from '@/hooks/usePagedSaves';
import {CardLink} from '@/components/cardLink/CardLink';
import {useCardVisibility} from '@/hooks/useCardVisibility';
import type {Link} from '@/lib/types/Link';
import {Chip, ChipRow} from '@/components/saves/Chips';
import {reviewTriggerService} from '@/lib/services/reviewTriggerService';

/**
 * Search: one box, kind chips with counts, results as rows, and a way to ask about the results.
 * The backend's search matches words (titles, text, sites, tags, with typo tolerance), not meaning,
 * so there is no "searching by meaning" line here; Ask is the place for questions.
 */
export default function SearchScreen() {
	const {c, isDark, space, type, sizes} = useStacksTheme();
	const router = useRouter();
	const isFocused = useIsFocused();
	const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
	const [text, setText] = useState('');
	const [term, setTerm] = useState<string | null>(null);
	// The picked chip belongs to the search it was picked in; a new search starts on All.
	const [picked, setPicked] = useState<{term: string | null; key: SearchScopeKey}>({term: null, key: 'all'});
	const scope: SearchScopeKey = picked.term === term ? picked.key : 'all';
	const setScope = (key: SearchScopeKey) => setPicked({term, key});

	// Search once typing pauses.
	useEffect(() => {
		const t = setTimeout(() => setTerm(searchTerm(text)), 350);
		return () => clearTimeout(t);
	}, [text]);

	// Ready to type when the tab opens with an empty box.
	useEffect(() => {
		if (!isFocused || text) return;
		const t = setTimeout(() => inputRef.current?.focus(), 150);
		return () => clearTimeout(t);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isFocused]);

	const counts = useQuery(SEARCH_COUNTS, {
		variables: {q: term ?? '', cap: COUNT_CAP},
		skip: !term,
		errorPolicy: 'all',
		fetchPolicy: 'no-cache',
	});
	const countBy = useMemo(() => readSearchCounts(term ? counts.data : null), [counts.data, term]);
	const countsReady = !!term && !counts.loading && Object.keys(countBy).length > 0;

	const build = useMemo(
		() => (term ? (page: number) => searchRequest({scope, query: term, page}) : null),
		[scope, term],
	);
	const listKey = `${scope}|${term ?? ''}`;
	const list = usePagedSaves({build, resetKey: listKey});

	// Same signal the old search sent for the store-review prompt.
	const tracked = useRef<string | null>(null);
	useEffect(() => {
		if (!term || list.loadedKey !== listKey || tracked.current === term) return;
		tracked.current = term;
		reviewTriggerService.trackSearchInteraction(term, list.items.length > 0).catch(() => {});
	}, [term, listKey, list.loadedKey, list.items.length]);

	const chips = SEARCH_SCOPES.filter(s => {
		if (s.key === 'all' || s.key === scope || !countsReady) return true;
		return (countBy[s.key] ?? 0) > 0;
	});

	const askAbout = useCallback(() => {
		if (!term) return;
		router.push({pathname: '/dashboard/ai', params: {q: term}} as any);
	}, [router, term]);

	const cards = useCardVisibility();
	const renderItem = useCallback(
		({item, index}: {item: RawSave; index: number}) => (
			<View style={{marginBottom: 12}}><CardLink link={item as unknown as Link} viewableItems={cards.viewableItems} isSearchResult /></View>
		),
		[cards.viewableItems],
	);

	const askChip = term ? (
		<Pressable
			accessibilityRole="button"
			onPress={askAbout}
			style={({pressed}) => [styles.ask, {backgroundColor: c.tint, opacity: pressed ? 0.8 : 1}]}
		>
			<MessageSquare size={18} color={c.brandFg} strokeWidth={1.8} />
			<Text style={{flex: 1, fontSize: 14, color: c.brandFg}} numberOfLines={2}>
				Ask what these say about {term}
			</Text>
		</Pressable>
	) : null;

	let empty: React.ReactNode = null;
	if (!term) {
		empty = (
			<View style={styles.message}>
				<Text style={[type.body, {color: c.ink2}]}>
					Look for anything you saved: articles, posts, videos, notes, pages and files.
				</Text>
				<Text style={[type.body, {color: c.muted}]}>
					Search finds words in titles, the saved text, sites and tags. To ask a question about your saves, use Ask.
				</Text>
			</View>
		);
	} else if (list.error) {
		empty = (
			<View style={styles.message}>
				<Text style={[type.body, {color: c.ink2}]}>Search didn’t go through. Check your connection and try again.</Text>
				<Pressable accessibilityRole="button" onPress={list.retry} hitSlop={8}>
					<Text style={{fontSize: 14, color: c.brandFg, fontWeight: '500'}}>Try again</Text>
				</Pressable>
			</View>
		);
	} else if (list.loading || list.loadedKey !== listKey) {
		empty = <ActivityIndicator style={{marginTop: 24}} color={c.muted} />;
	} else {
		const scopeLabel = SEARCH_SCOPES.find(s => s.key === scope)?.label;
		empty = (
			<View style={[styles.message, {gap: 14}]}>
				<Text style={[type.body, {color: c.ink2}]}>
					{scope === 'all'
						? `Nothing you saved matches “${term}”.`
						: `No ${scopeLabel?.toLowerCase()} match “${term}”.`}
				</Text>
				<Text style={[type.body, {color: c.muted}]}>
					Try fewer or different words{scope === 'all' ? '' : ', or look in All'}. Ask can also look for it in other words.
				</Text>
				{askChip}
			</View>
		);
	}

	return (
		<SafeAreaView style={[styles.screen, {backgroundColor: c.paper}]} edges={['top']}>
			{isFocused && <StatusBar style={isDark ? 'light' : 'dark'} />}
			<View style={{paddingHorizontal: space.xl, paddingTop: space.md, gap: 14}}>
				<View style={{flexDirection: 'row', alignItems: 'center', gap: 4}}>
					{router.canGoBack() && (
						<Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={{marginLeft: -6}}>
							<ChevronLeft size={28} color={c.ink} strokeWidth={1.8} />
						</Pressable>
					)}
					<Text accessibilityRole="header" style={[type.screenTitle, {color: c.ink}]}>Search</Text>
				</View>

				<View style={[styles.box, {height: sizes.searchBox, borderRadius: sizes.searchBox / 2, backgroundColor: c.surface, borderColor: c.brand}]}>
					<SearchIcon size={18} color={c.brandFg} strokeWidth={1.8} />
					<TextInput
						ref={inputRef}
						value={text}
						onChangeText={setText}
						onSubmitEditing={() => setTerm(searchTerm(text))}
						placeholder="Search your saves"
						placeholderTextColor={c.muted}
						accessibilityLabel="Search your saves"
						returnKeyType="search"
						autoCorrect={false}
						autoCapitalize="none"
						style={[styles.input, {color: c.ink}]}
					/>
					{text ? (
						<Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => setText('')}>
							<X size={18} color={c.muted} strokeWidth={1.8} />
						</Pressable>
					) : null}
				</View>

				{term ? (
					<ChipRow>
						{chips.map(s => (
							<Chip
								key={s.key}
								label={s.label}
								count={countsReady ? countLabel(countBy[s.key]) : undefined}
								on={scope === s.key}
								onPress={() => setScope(s.key)}
							/>
						))}
					</ChipRow>
				) : null}
			</View>

			<FlatList
				{...cards.listProps}
				data={term ? list.items : []}
				keyExtractor={item => String(item.id)}
				renderItem={renderItem}
				contentContainerStyle={{paddingHorizontal: space.xl, paddingTop: 14, paddingBottom: 32}}
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="on-drag"
				onEndReached={list.loadMore}
				onEndReachedThreshold={0.6}
				ListEmptyComponent={empty}
				ListFooterComponent={
					term && list.items.length > 0 ? (
						<View style={{gap: 14, paddingTop: 14}}>
							{list.loading && !list.refreshing ? <ActivityIndicator color={c.muted} /> : null}
							{list.error ? (
								<Pressable accessibilityRole="button" onPress={list.retry} hitSlop={8}>
									<Text style={{fontSize: 13, color: c.brandFg}}>Couldn’t load more. Try again</Text>
								</Pressable>
							) : null}
							{askChip}
						</View>
					) : undefined
				}
				refreshControl={
					term ? (
						<RefreshControl
							refreshing={list.refreshing}
							tintColor={c.muted}
							onRefresh={() => {
								list.refresh();
								counts.refetch().catch(() => {});
							}}
						/>
					) : undefined
				}
			/>
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	screen: {flex: 1},
	box: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderWidth: 1},
	input: {flex: 1, fontSize: 15, paddingVertical: 10},
	message: {gap: 10, paddingTop: 8},
	ask: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14},
});
