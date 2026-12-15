import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {useIsFocused} from 'expo-router';
import {useQuery} from '@apollo/client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {ArrowUpDown, ChevronDown, Plus, SlidersHorizontal} from 'lucide-react-native';
import {useStacksTheme} from '@/constants/stacksTheme';
import {QUERY_USER_REPOSITORIES} from '@/lib/api/graphql/queries';
import {SELECTED_WORKSPACE_ID_KEY, SELECTED_WORKSPACE_KEY} from '@/lib/constants';
import {LIBRARY_STACKS} from '@/lib/library/documents';
import {
	activeFilterCount,
	DATE_PRESETS,
	DEFAULT_SORT,
	hasClientFilters,
	kindTabs,
	libraryRequest,
	matchesClientFilters,
	NO_FILTERS,
	pastDateRange,
	SORTS,
	sortsFor,
	stackLabel,
	VIEWS,
	type LibraryFilters,
	type LibraryScope,
	type RawSave,
	type SmartCollection,
	type SortKey,
	type ViewKey,
} from '@/lib/library/model';
import {usePagedSaves} from '@/hooks/usePagedSaves';
import {CardLink} from '@/components/cardLink/CardLink';
import {useCardVisibility} from '@/hooks/useCardVisibility';
import type {Link} from '@/lib/types/Link';
import {BottomSheet, Chip, ChipRow, SheetOption} from '@/components/saves/Chips';
import {LibraryShortcuts} from '@/components/library/LibraryShortcuts';
import BottomDrawer from '@/components/BottomDrawer/BottomDrawer';

const ALL_WORKSPACES = 'All Workspaces';

type Repo = {id: string | number; name: string; repository_type?: string | null};

/**
 * The selected workspace, kept in the same AsyncStorage keys as before (all-links, collections and
 * the add-link sheet read them): the stored one, else the personal workspace, else all of them.
 */
function useWorkspace(repos: Repo[] | undefined, reposSettled: boolean) {
	const [name, setName] = useState<string | null>(null);
	const [id, setId] = useState<string>('');
	const [ready, setReady] = useState(false);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const stored = await AsyncStorage.getItem(SELECTED_WORKSPACE_KEY);
				if (stored) {
					let storedId = (await AsyncStorage.getItem(SELECTED_WORKSPACE_ID_KEY)) ?? '';
					if (stored !== ALL_WORKSPACES) {
						const repo = repos?.find(r => r.name === stored);
						if (repo) {
							storedId = String(repo.id);
							await AsyncStorage.setItem(SELECTED_WORKSPACE_ID_KEY, storedId);
						}
					} else {
						storedId = '';
					}
					if (cancelled) return;
					setName(stored);
					setId(storedId);
					setReady(true);
					return;
				}
				if (!reposSettled) return;
				const personal = repos?.find(r => r.repository_type === 'personal');
				const nextName = personal ? personal.name : ALL_WORKSPACES;
				const nextId = personal ? String(personal.id) : '';
				await AsyncStorage.setItem(SELECTED_WORKSPACE_KEY, nextName);
				await AsyncStorage.setItem(SELECTED_WORKSPACE_ID_KEY, nextId);
				if (cancelled) return;
				setName(nextName);
				setId(nextId);
				setReady(true);
			} catch (error) {
				console.error('Error loading workspace:', error);
				if (!cancelled) setReady(true);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [repos, reposSettled]);

	const choose = useCallback(async (workspace: string) => {
		const repo = workspace === ALL_WORKSPACES ? null : repos?.find(r => r.name === workspace);
		const nextId = repo ? String(repo.id) : '';
		try {
			await AsyncStorage.setItem(SELECTED_WORKSPACE_KEY, workspace);
			await AsyncStorage.setItem(SELECTED_WORKSPACE_ID_KEY, nextId);
		} catch (error) {
			console.error('Error saving workspace:', error);
		}
		setName(workspace);
		setId(nextId);
	}, [repos]);

	return {name: name ?? ALL_WORKSPACES, id, ready, choose};
}

/**
 * Library: the web app's library on the phone. Views (All, Inbox, Favourites, Files, Pages), the
 * kind tabs (smart collections with saves), sort and a small filter sheet, then the saves as an
 * infinite list. The old Library's shortcuts, workspaces and add button stay here.
 */
export default function LibraryScreen() {
	const {c, isDark, space, type} = useStacksTheme();
	const isFocused = useIsFocused();

	const reposQuery = useQuery(QUERY_USER_REPOSITORIES);
	const repos: Repo[] | undefined = reposQuery.data?.user?.repositories;
	const workspace = useWorkspace(repos, !reposQuery.loading);

	const stacksQuery = useQuery<{stacks: SmartCollection[]}>(LIBRARY_STACKS, {fetchPolicy: 'cache-and-network'});

	const [view, setView] = useState<ViewKey>('all');
	const [stack, setStack] = useState<string | undefined>(undefined);
	const [sort, setSort] = useState<SortKey>(DEFAULT_SORT);
	const [filters, setFilters] = useState<LibraryFilters>(NO_FILTERS);
	const [sheet, setSheet] = useState<null | 'sort' | 'filter' | 'workspace'>(null);
	const [adding, setAdding] = useState(false);

	const scope: LibraryScope = useMemo(() => ({view, stack: view === 'all' ? stack : undefined}), [view, stack]);
	const effectiveSort: SortKey = view === 'pages' && sort === 'loved' ? DEFAULT_SORT : sort;
	const tabs = useMemo(() => kindTabs(stacksQuery.data?.stacks, scope.stack), [stacksQuery.data, scope.stack]);

	const build = useMemo(
		() =>
			workspace.ready
				? (page: number) => libraryRequest({scope, sort: effectiveSort, filters, repositoryId: workspace.id, page})
				: null,
		[workspace.ready, workspace.id, scope, effectiveSort, filters],
	);
	const clientFiltered = hasClientFilters(filters, scope);
	const keep = useMemo(
		() => (clientFiltered ? (s: RawSave) => matchesClientFilters(s, filters, scope) : undefined),
		[clientFiltered, filters, scope],
	);
	const stopAfter = useMemo(
		() => (filters.date ? (last: RawSave | undefined) => pastDateRange(last, filters, effectiveSort) : undefined),
		[filters, effectiveSort],
	);
	const listKey = JSON.stringify([workspace.ready, workspace.id, scope, effectiveSort, filters]);
	const list = usePagedSaves({build, keep, stopAfter, resetKey: listKey});
	// Filtered on the phone: a run of pages can add no visible rows, so the list cannot grow enough
	// to scroll further. Offer the next pages by hand then.
	const canLoadMoreByHand = !!keep && list.hasMore && !list.loading && !list.error;

	const pickView = (key: ViewKey) => {
		setView(key);
		setStack(undefined);
	};

	const cards = useCardVisibility();
	const renderItem = useCallback(
		({item, index}: {item: RawSave; index: number}) => (
			<View style={{marginBottom: 12}}><CardLink link={item as unknown as Link} viewableItems={cards.viewableItems} /></View>
		),
		[cards.viewableItems],
	);

	const filterCount = activeFilterCount(filters);
	const sortLabel = SORTS.find(s => s.key === effectiveSort)?.label ?? 'Newest saved';
	const stackName = scope.stack ? stackLabel(tabs.find(t => t.slug === scope.stack) ?? {slug: scope.stack}) : null;

	const header = (
		<View style={{gap: 14, paddingBottom: 14}}>
			<View style={styles.titleRow}>
				<Text accessibilityRole="header" style={[type.screenTitle, {color: c.ink, flex: 1}]}>Library</Text>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`Workspace: ${workspace.name}. Change workspace`}
					onPress={() => setSheet('workspace')}
					hitSlop={6}
					style={[styles.workspace, {borderColor: c.line, backgroundColor: c.surface}]}
				>
					<Text numberOfLines={1} style={{fontSize: 13, color: c.ink, maxWidth: 140}}>{workspace.name}</Text>
					<ChevronDown size={15} color={c.muted} strokeWidth={1.8} />
				</Pressable>
			</View>

			<LibraryShortcuts stacks={stacksQuery.data?.stacks} />

			<ChipRow>
				{VIEWS.map(v => (
					<Chip key={v.key} label={v.label} on={view === v.key} onPress={() => pickView(v.key)} />
				))}
			</ChipRow>

			{view === 'all' && tabs.length > 0 ? (
				<ChipRow>
					<Chip label="Every kind" on={!scope.stack} onPress={() => setStack(undefined)} />
					{tabs.map(t => (
						<Chip
							key={t.slug}
							label={stackLabel(t)}
							count={t.links_count.toLocaleString('en-US')}
							on={scope.stack === t.slug}
							onPress={() => setStack(scope.stack === t.slug ? undefined : t.slug)}
						/>
					))}
				</ChipRow>
			) : null}

			<View style={styles.controls}>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`Sort: ${sortLabel}`}
					onPress={() => setSheet('sort')}
					hitSlop={6}
					style={styles.control}
				>
					<ArrowUpDown size={15} color={c.ink2} strokeWidth={1.8} />
					<Text style={{fontSize: 13, color: c.ink2}}>{sortLabel}</Text>
				</Pressable>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={filterCount ? `Filter, ${filterCount} on` : 'Filter'}
					onPress={() => setSheet('filter')}
					hitSlop={6}
					style={styles.control}
				>
					<SlidersHorizontal size={15} color={filterCount ? c.brandFg : c.ink2} strokeWidth={1.8} />
					<Text style={{fontSize: 13, color: filterCount ? c.brandFg : c.ink2, fontWeight: filterCount ? '500' : '400'}}>
						{filterCount ? `Filter · ${filterCount}` : 'Filter'}
					</Text>
				</Pressable>
			</View>
		</View>
	);

	let empty: React.ReactNode;
	if (list.error) {
		empty = (
			<View style={styles.message}>
				<Text style={[type.body, {color: c.ink2}]}>Your saves didn’t load. Check your connection and try again.</Text>
				<Pressable accessibilityRole="button" onPress={list.retry} hitSlop={8}>
					<Text style={{fontSize: 14, color: c.brandFg, fontWeight: '500'}}>Try again</Text>
				</Pressable>
			</View>
		);
	} else if (list.loading || !workspace.ready || list.loadedKey !== listKey) {
		empty = <ActivityIndicator style={{marginTop: 24}} color={c.muted} />;
	} else if (canLoadMoreByHand) {
		empty = (
			<View style={styles.message}>
				<Text style={[type.body, {color: c.ink2}]}>Nothing matches yet in the saves looked at so far.</Text>
				<Pressable accessibilityRole="button" onPress={list.loadMore} hitSlop={8}>
					<Text style={{fontSize: 14, color: c.brandFg, fontWeight: '500'}}>Look further back</Text>
				</Pressable>
			</View>
		);
	} else if (filterCount) {
		empty = (
			<View style={styles.message}>
				<Text style={[type.body, {color: c.ink2}]}>Nothing here matches these filters.</Text>
				<Pressable accessibilityRole="button" onPress={() => setFilters(NO_FILTERS)} hitSlop={8}>
					<Text style={{fontSize: 14, color: c.brandFg, fontWeight: '500'}}>Clear filters</Text>
				</Pressable>
			</View>
		);
	} else {
		const copy =
			stackName ? `Nothing in ${stackName} yet.` :
			view === 'inbox' ? 'Your inbox is clear. Saves that aren’t in a collection yet land here.' :
			view === 'favourites' ? 'No favourites yet. Star a save to keep it here.' :
			view === 'files' ? 'No files or images yet. Files, images and voice notes you upload show here.' :
			view === 'pages' ? 'No pages yet. Tap + to write one.' :
			'Nothing saved yet. Share a link to Stacks from any app, or tap + to add one.';
		empty = (
			<View style={styles.message}>
				<Text style={[type.body, {color: c.ink2}]}>{copy}</Text>
			</View>
		);
	}

	return (
		<SafeAreaView style={[styles.screen, {backgroundColor: c.paper}]} edges={['top']}>
			{isFocused && <StatusBar style={isDark ? 'light' : 'dark'} />}
			<FlatList
				{...cards.listProps}
				data={list.items}
				keyExtractor={item => String(item.id)}
				renderItem={renderItem}
				ListHeaderComponent={header}
				ListEmptyComponent={empty}
				ListFooterComponent={
					list.items.length > 0 ? (
						<View style={{paddingVertical: 16, alignItems: 'center'}}>
							{list.loading && !list.refreshing ? <ActivityIndicator color={c.muted} /> : null}
							{list.error ? (
								<Pressable accessibilityRole="button" onPress={list.retry} hitSlop={8}>
									<Text style={{fontSize: 13, color: c.brandFg}}>Couldn’t load more. Try again</Text>
								</Pressable>
							) : null}
							{canLoadMoreByHand ? (
								<Pressable accessibilityRole="button" onPress={list.loadMore} hitSlop={8}>
									<Text style={{fontSize: 13, color: c.brandFg}}>Load more</Text>
								</Pressable>
							) : null}
						</View>
					) : undefined
				}
				contentContainerStyle={{paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: 96}}
				onEndReached={list.loadMore}
				onEndReachedThreshold={0.6}
				refreshControl={
					<RefreshControl
						refreshing={list.refreshing}
						tintColor={c.muted}
						onRefresh={() => {
							list.refresh();
							stacksQuery.refetch().catch(() => {});
						}}
					/>
				}
			/>

			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Add a link, note, page or file"
				onPress={() => setAdding(true)}
				style={({pressed}) => [styles.fab, {backgroundColor: c.brand, opacity: pressed ? 0.85 : 1}]}
			>
				<Plus size={24} color={c.onBrand} strokeWidth={2} />
			</Pressable>
			<BottomDrawer isVisible={adding} onClose={() => setAdding(false)} />

			<BottomSheet visible={sheet === 'sort'} title="Sort" onClose={() => setSheet(null)}>
				{sortsFor(view).map(s => (
					<SheetOption
						key={s.key}
						label={s.label}
						on={effectiveSort === s.key}
						onPress={() => {
							setSort(s.key);
							setSheet(null);
						}}
					/>
				))}
			</BottomSheet>

			<FilterSheet
				visible={sheet === 'filter'}
				filters={filters}
				onChange={setFilters}
				onClose={() => setSheet(null)}
			/>

			<BottomSheet visible={sheet === 'workspace'} title="Workspace" onClose={() => setSheet(null)}>
				{[ALL_WORKSPACES, ...(repos ?? []).map(r => r.name)].map(name => (
					<SheetOption
						key={name}
						label={name}
						on={workspace.name === name}
						onPress={() => {
							workspace.choose(name);
							setSheet(null);
						}}
					/>
				))}
			</BottomSheet>
		</SafeAreaView>
	);
}

function FilterSheet({visible, filters, onChange, onClose}: {
	visible: boolean;
	filters: LibraryFilters;
	onChange: (f: LibraryFilters) => void;
	onClose: () => void;
}) {
	const {c, type} = useStacksTheme();
	return (
		<BottomSheet
			visible={visible}
			title="Filter"
			onClose={onClose}
			footer={
				<View style={styles.sheetFooter}>
					<Pressable accessibilityRole="button" onPress={() => onChange(NO_FILTERS)} hitSlop={8} disabled={!activeFilterCount(filters)}>
						<Text style={{fontSize: 14, color: activeFilterCount(filters) ? c.brandFg : c.muted}}>Clear</Text>
					</Pressable>
					<Pressable
						accessibilityRole="button"
						onPress={onClose}
						style={({pressed}) => [styles.done, {backgroundColor: c.brand, opacity: pressed ? 0.85 : 1}]}
					>
						<Text style={{fontSize: 14, color: c.onBrand, fontWeight: '500'}}>Done</Text>
					</Pressable>
				</View>
			}
		>
			<SheetOption
				label="Has a note"
				hint="Only saves you wrote a note on"
				on={filters.hasNote}
				onPress={() => onChange({...filters, hasNote: !filters.hasNote})}
			/>
			<Text style={[type.label, {color: c.muted, marginTop: 18, marginBottom: 2}]}>Saved</Text>
			<SheetOption label="Any time" on={!filters.date} onPress={() => onChange({...filters, date: undefined})} />
			{DATE_PRESETS.map(p => (
				<SheetOption key={p.key} label={p.label} on={filters.date === p.key} onPress={() => onChange({...filters, date: p.key})} />
			))}
		</BottomSheet>
	);
}

const styles = StyleSheet.create({
	screen: {flex: 1},
	titleRow: {flexDirection: 'row', alignItems: 'center', gap: 12},
	workspace: {flexDirection: 'row', alignItems: 'center', gap: 4, height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1},
	controls: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
	control: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4},
	message: {gap: 10, paddingTop: 8},
	fab: {
		position: 'absolute',
		right: 20,
		bottom: 20,
		width: 56,
		height: 56,
		borderRadius: 28,
		alignItems: 'center',
		justifyContent: 'center',
		shadowColor: '#000',
		shadowOpacity: 0.18,
		shadowRadius: 8,
		shadowOffset: {width: 0, height: 3},
		elevation: 4,
	},
	sheetFooter: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18},
	done: {height: 40, paddingHorizontal: 22, borderRadius: 20, alignItems: 'center', justifyContent: 'center'},
});
