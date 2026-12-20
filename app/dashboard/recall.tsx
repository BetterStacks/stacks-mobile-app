import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {useFocusEffect, useRouter} from 'expo-router';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {useSharedValue} from 'react-native-reanimated';
import {useApolloClient} from '@apollo/client';
import * as Haptics from 'expo-haptics';
import {ArrowUp, ChevronLeft, Heart, X} from 'lucide-react-native';
import {Toast} from 'toastify-react-native';

import Card from '@/components/recall/Card';
import {useStacksTheme} from '@/constants/stacksTheme';
import {Link} from '@/lib/types/Link';
import {MUTATION_HEART_LINK} from '@/lib/api/graphql/mutations';
import {useRecallCards, useRecallFeedback} from '@/hooks/useRecallCards';
import {askAboutRoute, openSave, openSaveOrLink} from '@/lib/navigation/openSave';
import {clampHearts, heartFlames, heartLabel, HEART_MAX} from '@/lib/hearts';
import {displayTitle} from '@/lib/saves';
import {
	actionForSwipe,
	appendNote,
	cleanNote,
	dayKey,
	exitDirection,
	NEXT_TIME_TEXT,
	outcomeOf,
	progressText,
	RecallAction,
	summaryText,
	tally,
} from '@/lib/recall/actions';

/** Up to 20 a session, as the old Recall pulled (the backend caps a session at 20). */
const SESSION_SIZE = 20;
/** Cards behind the current one that are drawn (the stack). */
const MAX_VISIBLE = 5;
/** After a heart, the card moves on once the taps stop for this long. */
const HEART_ADVANCE_MS = 900;

/**
 * Recall (decisions/0019): up to 20 saves, one at a time, each with why it came back. Under the card:
 * Let go, heart and Open; below, Ask about this and Add a line on why. Swipe left skips, swipe
 * right hearts. Every choice goes to recall_feedback, which teaches what comes back and when.
 * Before the backend has recall_session, the cards are random saves and nothing is sent
 * (hooks/useRecallCards.ts).
 */
export default function RecallScreen() {
	const router = useRouter();
	const client = useApolloClient();
	const {c, isDark, type} = useStacksTheme();
	const recall = useRecallCards<Link>({size: SESSION_SIZE, fallbackPerPage: SESSION_SIZE, fetchPolicy: 'network-only'});
	const {cards, mode} = recall;
	const feedback = useRecallFeedback(mode, recall.sessionId);

	const [currentIndex, setCurrentIndex] = useState(0);
	const [fling, setFling] = useState<{index: number; dir: 1 | -1} | null>(null);
	const [actions, setActions] = useState<Record<string, RecallAction[]>>({});
	const [hearts, setHearts] = useState<Record<string, number>>({});
	const [notes, setNotes] = useState<Record<string, string>>({});
	const [noteOpen, setNoteOpen] = useState(false);
	const [noteText, setNoteText] = useState('');
	const [savingNote, setSavingNote] = useState(false);
	const animatedValue = useSharedValue(0);
	const heartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	/** Cards a button sent off, so the exit itself is not counted again as a swipe. */
	const thrown = useRef<Set<string>>(new Set());

	const total = cards.length;
	const current = currentIndex < total ? cards[currentIndex] : null;
	const done = total > 0 && currentIndex >= total;

	// A new set of cards (first load, "Five more now") starts from the top.
	const cardsKey = cards.map(x => x.link.id).join(',');
	const loadedDay = useRef<string | null>(null);
	useEffect(() => {
		if (cardsKey) loadedDay.current = dayKey(new Date());
		setCurrentIndex(0);
		setFling(null);
		animatedValue.value = 0;
		thrown.current = new Set();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [cardsKey]);

	// The note box belongs to one card.
	useEffect(() => {
		setNoteOpen(false);
		setNoteText('');
	}, [currentIndex]);

	useEffect(() => () => {
		if (heartTimer.current) clearTimeout(heartTimer.current);
	}, []);

	const record = useCallback((id: string, action: RecallAction) => {
		setActions(prev => ({...prev, [id]: [...(prev[id] ?? []), action]}));
	}, []);

	const heartCount = (link: Link) => clampHearts(hearts[link.id] ?? link.heart_count ?? 0);

	const sendHeart = useCallback(
		(link: Link) => {
			const next = clampHearts((hearts[link.id] ?? link.heart_count ?? 0) + 1);
			setHearts(prev => ({...prev, [link.id]: next}));
			record(link.id, 'heart');
			if (mode === 'session') {
				feedback(link, 'heart').then(res => {
					if (res?.ok && typeof res.heartCount === 'number') {
						const server = res.heartCount;
						setHearts(prev => ({...prev, [link.id]: Math.max(prev[link.id] ?? 0, server)}));
					}
				});
			} else {
				// No recall_feedback yet: the heart still counts, through heart_link.
				client.mutate({mutation: MUTATION_HEART_LINK, variables: {link_id: link.id, delta: 1}}).catch(() => {
					Toast.error("Couldn't save your heart", 'bottom');
				});
			}
		},
		[client, feedback, hearts, mode, record],
	);

	const throwCard = useCallback(
		(action: RecallAction) => {
			if (!current) return;
			thrown.current.add(current.link.id);
			setFling({index: currentIndex, dir: exitDirection(action)});
		},
		[current, currentIndex],
	);

	const act = useCallback(
		(action: 'let_go' | 'open' | 'ask') => {
			// Already on its way out (a double tap): do nothing twice.
			if (!current || thrown.current.has(current.link.id)) return;
			if (heartTimer.current) clearTimeout(heartTimer.current);
			const link = current.link;
			record(link.id, action);
			void feedback(link, action);
			// A web save opens its page with the card docked at the bottom; anything else opens its detail.
			if (action === 'open') openSaveOrLink(router, link);
			if (action === 'ask') router.push(askAboutRoute(link.id) as any);
			throwCard(action);
		},
		[current, feedback, record, router, throwCard],
	);

	const tapHeart = useCallback(() => {
		if (!current || thrown.current.has(current.link.id) || heartCount(current.link) >= HEART_MAX) return;
		Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
		sendHeart(current.link);
		if (heartTimer.current) clearTimeout(heartTimer.current);
		heartTimer.current = setTimeout(() => {
			heartTimer.current = null;
			throwCard('heart');
		}, HEART_ADVANCE_MS);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [current, sendHeart, throwCard, hearts]);

	const onSwipe = useCallback(
		(link: Link, dir: 1 | -1) => {
			setFling(null);
			if (thrown.current.has(link.id)) return;
			if (heartTimer.current) {
				clearTimeout(heartTimer.current);
				heartTimer.current = null;
			}
			const action = actionForSwipe(dir);
			if (action === 'heart') sendHeart(link);
			else {
				record(link.id, action);
				void feedback(link, action);
			}
		},
		[feedback, record, sendHeart],
	);

	const submitNote = async () => {
		if (!current) return;
		const line = cleanNote(noteText);
		if (!line) {
			setNoteOpen(false);
			return;
		}
		const link = current.link;
		setSavingNote(true);
		const res = await feedback(link, 'note', line);
		setSavingNote(false);
		if (!res?.ok) {
			Toast.error("Couldn't add your note", 'bottom');
			return;
		}
		const merged = appendNote(notes[link.id] ?? link.notes, line);
		setNotes(prev => ({...prev, [link.id]: merged}));
		const ref = client.cache.identify(link as any);
		if (ref) client.cache.modify({id: ref, fields: {notes: () => merged}});
		record(link.id, 'note');
		setNoteText('');
		setNoteOpen(false);
		Toast.success('Added to why you saved it', 'bottom');
	};

	const fiveMore = () => {
		setActions({});
		setHearts({});
		setNotes({});
		setCurrentIndex(0);
		setFling(null);
		animatedValue.value = 0;
		thrown.current = new Set();
		recall.refetch();
	};

	const fiveMoreRef = useRef(fiveMore);
	fiveMoreRef.current = fiveMore;
	// The screen stays mounted as a tab: a session loaded on an earlier day gives way to today's.
	useFocusEffect(
		useCallback(() => {
			if (loadedDay.current && loadedDay.current !== dayKey(new Date())) {
				loadedDay.current = null;
				fiveMoreRef.current();
			}
		}, []),
	);

	const goBack = () => (router.canGoBack() ? router.back() : router.replace('/dashboard' as any));

	const shown = useMemo(
		() => cards.map(card => ({...card.link, notes: notes[card.link.id] ?? card.link.notes, heart_count: hearts[card.link.id] ?? card.link.heart_count})),
		[cards, notes, hearts],
	);

	const summary = useMemo(() => {
		const outcomes = cards.map(card => outcomeOf(actions[card.link.id]));
		return {
			text: summaryText(tally(outcomes)),
			kept: cards.filter((_, i) => outcomes[i] === 'kept').map(x => x.link),
			letGo: cards.filter((_, i) => outcomes[i] === 'let_go').map(x => x.link),
		};
	}, [cards, actions]);

	const count = current ? heartCount(current.link) : 0;
	const flames = heartFlames(count);

	return (
		<GestureHandlerRootView style={{flex: 1}}>
			<SafeAreaView style={[styles.screen, {backgroundColor: c.paper}]} edges={['top']}>
				<StatusBar style={isDark ? 'light' : 'dark'} />
				<KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
					<View style={styles.header}>
						<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} hitSlop={10} style={styles.back}>
							<ChevronLeft size={24} color={c.ink} strokeWidth={1.8} />
						</Pressable>
						<Text accessibilityRole="header" style={[type.screenTitle, {color: c.ink, flex: 1}]}>Recall</Text>
						{!done && total > 0 && (
							<Text accessibilityLabel={`Card ${progressText(currentIndex, total)}`} style={[type.caption, {color: c.muted, fontVariant: ['tabular-nums']}]}>
								{progressText(currentIndex, total)}
							</Text>
						)}
					</View>

					{recall.loading && total === 0 ? (
						<View style={styles.center}>
							<ActivityIndicator color={c.muted} />
						</View>
					) : recall.error && total === 0 ? (
						<View style={styles.center}>
							<Text style={[type.body, {color: c.ink2, textAlign: 'center'}]}>Couldn't load Recall.</Text>
							<Pressable accessibilityRole="button" onPress={() => recall.refetch()} style={[styles.pill, {borderColor: c.line, borderWidth: 1, marginTop: 14}]}>
								<Text style={{color: c.ink, fontSize: 14.5}}>Try again</Text>
							</Pressable>
						</View>
					) : total === 0 ? (
						<View style={styles.center}>
							<Text style={[type.sectionTitle, {color: c.ink, textAlign: 'center'}]}>Nothing to bring back yet</Text>
							<Text style={[type.body, {color: c.muted, textAlign: 'center', marginTop: 8}]}>
								Save a few things and Recall will bring them back here.
							</Text>
						</View>
					) : done ? (
						<ScrollView contentContainerStyle={styles.doneWrap}>
							<Text accessibilityRole="header" style={[type.detailTitle, {color: c.ink}]}>Done for today</Text>
							<Text style={[type.reading, {color: c.ink2, marginTop: 10}]}>{summary.text}</Text>
							{summary.kept.length > 0 && <DoneList title="Kept" links={summary.kept} onOpen={id => openSave(router, id)} />}
							{summary.letGo.length > 0 && <DoneList title="Let go" links={summary.letGo} />}
							<Text style={[type.body, {color: c.muted, marginTop: 28}]}>{NEXT_TIME_TEXT}</Text>
							<Pressable accessibilityRole="button" onPress={fiveMore} hitSlop={10} style={{marginTop: 10, alignSelf: 'flex-start'}}>
								<Text style={{fontSize: 14, color: c.brandFg}}>More now</Text>
							</Pressable>
						</ScrollView>
					) : (
						<>
							{current && (
								<Text numberOfLines={1} style={[styles.reason, {color: c.brandFg}]} accessibilityLabel={`Why this came back: ${current.reasonText}`}>
									{current.reasonText}
								</Text>
							)}

							<View style={styles.cardContainer}>
								{shown.map((item, index) => {
									if (index > currentIndex + MAX_VISIBLE || index < currentIndex) return null;
									return (
										<Card
											key={item.id}
											maxVisibleItems={MAX_VISIBLE}
											item={item}
											index={index}
											dataLength={shown.length}
											animatedValue={animatedValue}
											currentIndex={currentIndex}
											setCurrentIndex={setCurrentIndex}
											colorScheme={isDark ? 'dark' : 'light'}
											onSwipe={dir => onSwipe(cards[index].link, dir)}
											fling={fling && fling.index === index ? fling.dir : 0}
										/>
									);
								})}
							</View>

							{current && (
								<View style={styles.controls}>
									<View style={styles.buttons}>
										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Let go"
											accessibilityHint="Shows it much less often"
											onPress={() => act('let_go')}
											style={({pressed}) => [styles.bigBtn, {borderColor: c.line, backgroundColor: c.surface, opacity: pressed ? 0.75 : 1}]}
										>
											<X size={20} color={c.ink2} strokeWidth={1.8} />
											<Text style={[styles.bigLabel, {color: c.ink2}]}>Let go</Text>
										</Pressable>
										<Pressable
											accessibilityRole="button"
											accessibilityLabel={heartLabel(count)}
											accessibilityHint="Brings it back more often"
											onPress={tapHeart}
											style={({pressed}) => [styles.heartBtn, {borderColor: c.brandFg, backgroundColor: c.tint, opacity: pressed ? 0.8 : 1}]}
										>
											<Heart size={26} color={c.brandFg} fill={count > 0 ? c.brandFg : 'transparent'} strokeWidth={1.8} />
											{count > 0 && (
												<Text style={[styles.heartCount, {color: c.brandFg}]}>
													{count}
													{flames ? ` ${flames}` : ''}
												</Text>
											)}
										</Pressable>
										<Pressable
											accessibilityRole="button"
											accessibilityLabel="Open"
											onPress={() => act('open')}
											style={({pressed}) => [styles.bigBtn, {borderColor: c.brand, backgroundColor: c.brand, opacity: pressed ? 0.85 : 1}]}
										>
											<Text style={[styles.bigLabel, {color: c.onBrand}]}>Open</Text>
										</Pressable>
									</View>

									{noteOpen ? (
										<View style={[styles.noteBox, {borderColor: c.line, backgroundColor: c.surface}]}>
											<TextInput
												value={noteText}
												onChangeText={setNoteText}
												autoFocus
												placeholder="Why did you save this?"
												placeholderTextColor={c.muted}
												accessibilityLabel="Add a line on why you saved this"
												returnKeyType="done"
												onSubmitEditing={submitNote}
												blurOnSubmit
												maxLength={1000}
												style={[styles.noteInput, {color: c.ink}]}
											/>
											<Pressable
												accessibilityRole="button"
												accessibilityLabel="Add note"
												onPress={submitNote}
												disabled={savingNote}
												style={[styles.noteSend, {backgroundColor: c.brand, opacity: savingNote ? 0.6 : 1}]}
											>
												{savingNote ? <ActivityIndicator size="small" color={c.onBrand} /> : <ArrowUp size={18} color={c.onBrand} strokeWidth={2} />}
											</Pressable>
										</View>
									) : (
										<View style={styles.links}>
											<Pressable accessibilityRole="button" onPress={() => act('ask')} hitSlop={8}>
												<Text style={[styles.smallLink, {color: c.ink2}]}>Ask about this</Text>
											</Pressable>
											{/* A note goes through recall_feedback; without the new backend there is nowhere to send it. */}
											{mode === 'session' && (
												<>
													<Text style={{color: c.muted}}>·</Text>
													<Pressable accessibilityRole="button" onPress={() => setNoteOpen(true)} hitSlop={8}>
														<Text style={[styles.smallLink, {color: c.ink2}]}>Add a line on why</Text>
													</Pressable>
												</>
											)}
										</View>
									)}
								</View>
							)}
						</>
					)}
				</KeyboardAvoidingView>
			</SafeAreaView>
		</GestureHandlerRootView>
	);
}

function DoneList({title, links, onOpen}: {title: string; links: Link[]; onOpen?: (id: string) => void}) {
	const {c, type} = useStacksTheme();
	return (
		<View style={{marginTop: 22, gap: 6}}>
			<Text style={[type.label, {color: c.muted}]}>{title}</Text>
			{links.map(l => {
				const t = displayTitle(l);
				return onOpen ? (
					<Pressable key={l.id} accessibilityRole="link" accessibilityLabel={t} onPress={() => onOpen(l.id)} hitSlop={4}>
						<Text numberOfLines={1} style={[type.body, {color: c.ink}]}>{t}</Text>
					</Pressable>
				) : (
					<Text key={l.id} numberOfLines={1} style={[type.body, {color: c.ink2}]}>{t}</Text>
				);
			})}
		</View>
	);
}

const styles = StyleSheet.create({
	screen: {flex: 1},
	header: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 4},
	back: {width: 32, height: 44, alignItems: 'flex-start', justifyContent: 'center'},
	center: {flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32},
	reason: {fontSize: 13.5, fontWeight: '500', textAlign: 'center', paddingHorizontal: 24, marginTop: 6},
	cardContainer: {flex: 1, justifyContent: 'center', alignItems: 'center'},
	controls: {paddingHorizontal: 20, paddingBottom: 18, gap: 14},
	buttons: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14},
	bigBtn: {flex: 1, maxWidth: 140, height: 52, borderRadius: 26, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6},
	bigLabel: {fontSize: 15.5, fontWeight: '500'},
	heartBtn: {minWidth: 64, height: 64, borderRadius: 32, borderWidth: 1.5, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4},
	heartCount: {fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums']},
	links: {flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10},
	smallLink: {fontSize: 14, textDecorationLine: 'underline'},
	noteBox: {flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 24, paddingLeft: 16, paddingRight: 6, minHeight: 48},
	noteInput: {flex: 1, fontSize: 15, paddingVertical: 10},
	noteSend: {width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center'},
	pill: {paddingHorizontal: 18, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center'},
	doneWrap: {paddingHorizontal: 24, paddingTop: 24, paddingBottom: 40},
});
