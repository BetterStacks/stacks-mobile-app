import React, {useMemo, useState} from 'react';
import {Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {router} from 'expo-router';
import {useQuery} from '@apollo/client';
import {Plus, Search} from 'lucide-react-native';
import BottomDrawer from '@/components/BottomDrawer/BottomDrawer';
import {useStacksTheme} from '@/constants/stacksTheme';
import {QUERY_LATEST_SAVES} from '@/lib/api/graphql/queries';
import {greeting, pickWorthAnotherLook} from '@/lib/plan';
import {usePlanStatus} from '@/hooks/usePlanStatus';
import {TrialCard} from '@/components/home/TrialCard';
import {HomeSave, SaveRow, WORTH_CARD_WIDTH, WorthCard} from '@/components/home/SaveItems';
import {ReminderOffer} from '@/components/home/ReminderOffer';
import {useRecallCards} from '@/hooks/useRecallCards';

/**
 * Home: ask box, the trial card (last week of the trial and two weeks after), what came in
 * lately, and a couple of older saves worth another look. The previous home (workspaces,
 * quick actions, categories, add-link button) lives on as the Library tab.
 */
export default function HomeScreen() {
	const {c, isDark, space, type} = useStacksTheme();
	const plan = usePlanStatus();
	const recent = useQuery<{links: HomeSave[]}>(QUERY_LATEST_SAVES, {variables: {perPage: 4}, fetchPolicy: 'cache-and-network'});
	// Recall's picks with why each came back (recall_session); before the backend has it, older
	// random saves from recall_links, each "From your library".
	const older = useRecallCards<HomeSave>({size: 6, fallbackPerPage: 30, fetchPolicy: 'cache-and-network', record: false});
	const [ask, setAsk] = useState('');
	const [adding, setAdding] = useState(false);

	const lately = (recent.data?.links ?? []).slice(0, 4);
	const worth = useMemo(() => {
		if (older.mode === 'session') return older.cards;
		const picked = new Set(pickWorthAnotherLook(older.cards.map(x => x.link), new Date(), 6).map(s => s.id));
		return older.cards.filter(x => picked.has(x.link.id));
	}, [older.mode, older.cards]);
	const refreshing = recent.networkStatus === 4 || older.networkStatus === 4;

	const submitAsk = () => {
		const q = ask.trim();
		setAsk('');
		router.push({pathname: '/dashboard/ai', params: q ? {q} : {}} as any);
	};

	return (
		<SafeAreaView style={[styles.screen, {backgroundColor: c.paper}]} edges={['top']}>
			<StatusBar style={isDark ? 'light' : 'dark'} />
			<ScrollView
				contentContainerStyle={{padding: space.xl, paddingBottom: 96, gap: 18}}
				keyboardShouldPersistTaps="handled"
				refreshControl={
					<RefreshControl
						refreshing={refreshing}
						tintColor={c.muted}
						onRefresh={() => {
							recent.refetch();
							older.refetch();
						}}
					/>
				}
			>
				<View style={styles.header}>
					<Text accessibilityRole="header" style={[type.screenTitle, {color: c.ink, flex: 1}]} numberOfLines={1}>
						{greeting(new Date(), plan.user?.name)}
					</Text>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Search your saves"
						onPress={() => router.push('/dashboard/search' as any)}
						hitSlop={8}
						style={[styles.iconButton, {borderColor: c.line, backgroundColor: c.surface}]}
					>
						<Search size={18} color={c.ink} strokeWidth={1.8} />
					</Pressable>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="You"
						onPress={() => router.push('/dashboard/profile' as any)}
						style={[styles.avatar, {backgroundColor: c.brand}]}
					>
						<Text style={{color: c.onBrand, fontSize: 14, fontWeight: '500'}}>
							{(plan.user?.name ?? 'S').trim().charAt(0).toUpperCase() || 'S'}
						</Text>
					</Pressable>
				</View>

				<View style={[styles.askBox, {backgroundColor: c.surface, borderColor: c.line}]}>
					<Search size={18} color={c.muted} strokeWidth={1.8} />
					<TextInput
						value={ask}
						onChangeText={setAsk}
						onSubmitEditing={submitAsk}
						returnKeyType="send"
						placeholder="Ask about anything you saved"
						placeholderTextColor={c.muted}
						accessibilityLabel="Ask about anything you saved"
						style={[styles.askInput, {color: c.ink}]}
					/>
				</View>

				{plan.card && <TrialCard state={plan.card} recap={plan.recap} canBuy={plan.canBuy} />}

				<SectionHead title="Came in lately" action="See all" onAction={() => router.push('/all-links' as any)} />
				{lately.length > 0 ? (
					<View style={{gap: 8}}>
						{lately.map(s => <SaveRow key={s.id} s={s} />)}
					</View>
				) : (
					<Text style={[type.body, {color: c.muted}]}>
						{recent.loading ? 'Loading your saves…' : 'Nothing saved yet. Share a link to Stacks from any app to save it.'}
					</Text>
				)}

				{worth.length > 0 && (
					<>
						<SectionHead title="Worth another look" action="More" onAction={() => router.push('/dashboard/recall' as any)} />
						<ScrollView
							horizontal
							showsHorizontalScrollIndicator={false}
							decelerationRate="fast"
							snapToInterval={WORTH_CARD_WIDTH + 12}
							snapToAlignment="start"
							style={styles.worthScroll}
							contentContainerStyle={styles.worthRow}
						>
							{worth.map((x, i) => <WorthCard key={x.link.id} s={x.link} index={i} reason={x.reasonText} />)}
						</ScrollView>
					</>
				)}

				{worth.length > 0 && <ReminderOffer />}
			</ScrollView>

			<Pressable
				accessibilityRole="button"
				accessibilityLabel="Add a link, note, page or file"
				onPress={() => setAdding(true)}
				style={({pressed}) => [styles.fab, {backgroundColor: c.brand, opacity: pressed ? 0.85 : 1}]}
			>
				<Plus size={24} color={c.onBrand} strokeWidth={2} />
			</Pressable>
			<BottomDrawer isVisible={adding} onClose={() => setAdding(false)} />
		</SafeAreaView>
	);
}

function SectionHead({title, action, onAction}: {title: string; action?: string; onAction?: () => void}) {
	const {c, type} = useStacksTheme();
	return (
		<View style={styles.sectionHead}>
			<Text accessibilityRole="header" style={[type.sectionTitle, {color: c.ink}]}>{title}</Text>
			{action && onAction && (
				<Pressable accessibilityRole="link" onPress={onAction} hitSlop={12}>
					<Text style={{fontSize: 13, color: c.ink2}}>{action}</Text>
				</Pressable>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	screen: {flex: 1},
	header: {flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8},
	avatar: {width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center'},
	iconButton: {width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center'},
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
	askBox: {flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 16, borderRadius: 24, borderWidth: 1},
	askInput: {flex: 1, fontSize: 15, paddingVertical: 12},
	sectionHead: {flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4},
	// Bleeds to the screen edges (the page has 20px side padding) so cards scroll in from the edge.
	worthScroll: {marginHorizontal: -20},
	worthRow: {flexDirection: 'row', gap: 12, paddingHorizontal: 20, alignItems: 'flex-start'},
});
