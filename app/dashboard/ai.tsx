import React, {type ComponentRef, useCallback, useEffect, useRef, useState} from 'react';
import {
	ActivityIndicator,
	Image,
	Linking,
	Modal,
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	Text,
	TextInput,
	View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {KeyboardAvoidingView} from 'react-native-keyboard-controller';
import {StatusBar} from 'expo-status-bar';
import {router, useLocalSearchParams} from 'expo-router';
import {useApolloClient, useQuery} from '@apollo/client';
import Markdown from 'react-native-markdown-display';
import uuid from 'react-native-uuid';
import {ArrowUp, History, ImageIcon, Paperclip, SquarePen, Square, X} from 'lucide-react-native';

import {useStacksTheme} from '@/constants/stacksTheme';
import {openUpgrade, usePlanStatus} from '@/hooks/usePlanStatus';
import {openSave} from '@/lib/navigation/openSave';
import {openLink} from '@/lib/linkViewer';
import {streamAsk} from '@/lib/ask/client';
import {statusLabel, type AskSource, type AskStatus} from '@/lib/ask/stream';
import {citationNumber, linkCitations, sourceMeta, sourcesToShow} from '@/lib/ask/citations';
import {errorCopy, limitCard, parseAskError, UNLIMITED_PLAN, type AskUsage} from '@/lib/ask/limit';
import {answerIdFor, chatTitle, scopeFromStored, storedToMessages, type AskContext, type ChatMsg, type RawChatMessage} from '@/lib/ask/messages';
import {QUERY_ASK_ABOUT, QUERY_ASK_CHAT_MESSAGES, QUERY_ASK_CHATS, QUERY_ASK_USAGE} from '@/lib/ask/queries';

/**
 * Ask: the web app's chat (POST app.betterstacks.com/api/v2/ask, lib/ask/client.ts) on the phone.
 * Answers come from the user's saves, streamed, with numbered citations; the cited saves show as
 * "From your saves" cards that open the save. Every chat is saved by the route (same chats as the
 * web), so Recent lists them and a follow-up continues the thread.
 *
 * Params: `q` asks a question at once in a new chat (Home, Search); `about` starts a new chat about
 * one save (Save detail's "Ask about this": the route's context.itemId).
 *
 * File attachments still live in Classic Ask (app/ask-classic.tsx), linked from here.
 */

type Turn = ChatMsg & {
	pending?: boolean;
	status?: AskStatus | null;
	/** the route's error text (JSON), on an answer that failed */
	error?: string | null;
	/** the answer stopped on a tool that needs the user's OK (only the web can give it) */
	awaitingConfirm?: boolean;
};

type ChatRow = {chat_uuid: string; title?: string | null; updated_at?: string | null; created_at?: string | null};

const newId = () => String(uuid.v4());
const CHATS_PAGE = 30;
const MESSAGES_PAGE = 100;
const WEB_CHAT = (id: string) => `https://app.betterstacks.com/chat/${id}`;
const AI_KEYS_URL = 'https://app.betterstacks.com/settings/ai';
const SUGGESTIONS = ['What did I save this week?', 'What have I been reading about lately?'];
const ABOUT_SUGGESTIONS = ['What is this about?', 'Find related saves'];

export default function AskScreen() {
	const {c, isDark, type} = useStacksTheme();
	const apollo = useApolloClient();
	const params = useLocalSearchParams<{q?: string; about?: string}>();

	const [chatId, setChatId] = useState(newId);
	const [messages, setMessages] = useState<Turn[]>([]);
	const [context, setContext] = useState<AskContext>({});
	const [input, setInput] = useState('');
	const [imageMode, setImageMode] = useState(false);
	const [busy, setBusy] = useState(false);
	const [reachedLimit, setReachedLimit] = useState<number | null>(null);
	const [historyOpen, setHistoryOpen] = useState(false);
	const [loadingChat, setLoadingChat] = useState(false);

	// the latest state for send(), which runs from effects and callbacks
	const live = useRef({chatId, messages, context});
	live.current = {chatId, messages, context};
	const abortRef = useRef<AbortController | null>(null);
	const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

	const usage = useQuery<{user: AskUsage & {id: string}}>(QUERY_ASK_USAGE, {errorPolicy: 'all', fetchPolicy: 'cache-and-network'});
	const about = useQuery<{link: {id: string; title?: string | null; target_url?: string | null} | null}>(QUERY_ASK_ABOUT, {
		variables: {id: context.itemId},
		skip: !context.itemId,
		errorPolicy: 'all',
	});
	const plan = usePlanStatus();
	// the count is for the free plan only (not a trial, a subscription or a lifetime deal), as on the web
	const metered = !!plan.user && (plan.status.kind === 'free' || plan.status.kind === 'trial_ended');
	const card = limitCard(usage.data?.user, {reachedLimit, canBuy: plan.canBuy, metered});

	const patchTurn = useCallback((id: string, patch: Partial<Turn>) => {
		setMessages(list => list.map(m => (m.id === id ? {...m, ...patch} : m)));
	}, []);

	/** Asks `history`'s last question (already in it) and streams the answer in below it. */
	const run = useCallback(
		async (history: Turn[], ctx: AskContext, id: string) => {
			const question = history[history.length - 1];
			const answerId = answerIdFor(question.id);
			setMessages([...history, {id: answerId, role: 'assistant', text: '', meta: {}, pending: true, status: null}]);
			setBusy(true);
			const abort = new AbortController();
			abortRef.current = abort;
			// what goes to the route: no failed or empty answers
			const sent = history.filter(m => !m.error && m.text.trim());
			const final = await streamAsk({chatId: id, messages: sent, context: ctx}, s => {
				patchTurn(answerId, {text: s.text, meta: s.metadata, status: s.status});
			}, abort.signal);
			// a newer question replaced this one (it aborted this run): leave the screen to that one
			const current = abortRef.current === abort;
			if (current) abortRef.current = null;
			const err = final.error ? parseAskError(final.error) : null;
			if (err?.kind === 'ask_limit' && current) {
				// the limit card says it; the question stays, the empty answer goes
				setReachedLimit(err.limit ?? usage.data?.user?.asks_limit ?? 20);
				setMessages(list => list.filter(m => m.id !== answerId));
			} else {
				patchTurn(answerId, {
					pending: false,
					status: null,
					text: final.text,
					meta: final.metadata,
					error: final.error,
					awaitingConfirm: final.awaitingConfirm,
				});
			}
			if (current) setBusy(false);
			usage.refetch().catch(() => {});
		},
		[patchTurn, usage],
	);

	const send = useCallback(
		(text: string, opts: {intent?: 'image'; fresh?: {context: AskContext}} = {}) => {
			const q = text.trim();
			if (!q) return;
			abortRef.current?.abort();
			let id = live.current.chatId;
			let ctx = live.current.context;
			let history = live.current.messages.filter(m => !m.pending);
			if (opts.fresh) {
				id = newId();
				ctx = opts.fresh.context;
				history = [];
				setChatId(id);
				setContext(ctx);
				setReachedLimit(null);
			}
			const question: Turn = {id: newId(), role: 'user', text: q, meta: {}, ...(opts.intent ? {intent: opts.intent} : {})};
			setInput('');
			setImageMode(false);
			void run([...history, question], ctx, id);
		},
		[run],
	);

	const retry = (answerId: string) => {
		const i = messages.findIndex(m => m.id === answerId);
		if (i < 1 || busy) return;
		void run(messages.slice(0, i), context, chatId);
	};

	const newChat = (ctx: AskContext = {}) => {
		abortRef.current?.abort();
		abortRef.current = null;
		setBusy(false);
		setChatId(newId());
		setMessages([]);
		setContext(ctx);
		setInput('');
		setImageMode(false);
		setReachedLimit(null);
	};

	const openChat = async (row: ChatRow) => {
		setHistoryOpen(false);
		newChat();
		setLoadingChat(true);
		try {
			const raw: RawChatMessage[] = [];
			for (let page = 1; page <= 20; page++) {
				const {data} = await apollo.query<{chat_messages: RawChatMessage[]}>({
					query: QUERY_ASK_CHAT_MESSAGES,
					variables: {uuid: row.chat_uuid, page, perPage: MESSAGES_PAGE},
					fetchPolicy: 'network-only',
				});
				const rows = data?.chat_messages ?? [];
				raw.push(...rows);
				if (rows.length < MESSAGES_PAGE) break;
			}
			setChatId(row.chat_uuid);
			setMessages(storedToMessages(raw));
			setContext(scopeFromStored(raw));
		} catch {
			setMessages([{id: newId(), role: 'assistant', text: '', meta: {}, error: JSON.stringify({error: 'network'})}]);
		} finally {
			setLoadingChat(false);
		}
	};

	// ?q= and ?about= (Home, Search, Save detail): used once, then cleared so the same one works again
	useEffect(() => {
		const q = typeof params.q === 'string' ? params.q.trim() : '';
		const aboutId = typeof params.about === 'string' ? params.about.trim() : '';
		if (!q && !aboutId) return;
		const ctx: AskContext = aboutId ? {itemId: aboutId} : {};
		if (q) send(q, {fresh: {context: ctx}});
		else newChat(ctx);
		router.setParams({q: '', about: ''});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [params.q, params.about]);

	useEffect(() => () => abortRef.current?.abort(), []);

	const canSend = input.trim().length > 0 && !loadingChat;
	const aboutTitle = context.itemId ? about.data?.link?.title?.trim() || 'this save' : null;
	const empty = messages.length === 0 && !loadingChat;

	return (
		<SafeAreaView style={[styles.screen, {backgroundColor: c.paper}]} edges={['top']}>
			<StatusBar style={isDark ? 'light' : 'dark'} />
			<KeyboardAvoidingView style={{flex: 1}} behavior="padding">
				<View style={styles.header}>
					<Text accessibilityRole="header" style={[type.screenTitle, {color: c.ink, flex: 1}]}>Ask</Text>
					<IconButton label="Recent chats" onPress={() => setHistoryOpen(true)}>
						<History size={20} color={c.ink2} strokeWidth={1.8} />
					</IconButton>
					<IconButton label="New chat" onPress={() => newChat()}>
						<SquarePen size={20} color={c.ink2} strokeWidth={1.8} />
					</IconButton>
				</View>

				<ScrollView
					ref={scrollRef}
					style={{flex: 1}}
					contentContainerStyle={styles.thread}
					keyboardShouldPersistTaps="handled"
					onContentSizeChange={() => scrollRef.current?.scrollToEnd({animated: true})}
				>
					{loadingChat && <ActivityIndicator color={c.muted} style={{marginTop: 24}} />}
					{empty && (
						<EmptyAsk
							aboutTitle={aboutTitle}
							onPick={q => send(q)}
						/>
					)}
					{messages.map(m =>
						m.role === 'user' ? (
							<UserBubble key={m.id} m={m} />
						) : (
							<Answer key={m.id} m={m} chatId={chatId} onRetry={() => retry(m.id)} />
						),
					)}
				</ScrollView>

				<View style={styles.bottom}>
					{card && (
						<View style={[styles.limit, {backgroundColor: c.noticeBg}]} accessibilityRole="summary">
							<Text style={{fontSize: 13.5, color: c.noticeFg, fontWeight: '500'}}>{card.title}</Text>
							<Text style={{fontSize: 13, lineHeight: 19, color: c.noticeFg}}>
								{card.showPlan ? card.body.slice(0, card.body.lastIndexOf(UNLIMITED_PLAN)) : card.body}
								{card.showPlan && (
									<Text accessibilityRole="link" onPress={() => openUpgrade('yearly')} style={{textDecorationLine: 'underline'}}>
										{UNLIMITED_PLAN}
									</Text>
								)}
								{card.showPlan && card.body.slice(card.body.lastIndexOf(UNLIMITED_PLAN) + UNLIMITED_PLAN.length)}
							</Text>
						</View>
					)}

					{(aboutTitle || imageMode) && (
						<View style={styles.chips}>
							{aboutTitle && (
								<Chip label={`About: ${aboutTitle}`} onRemove={() => setContext(({itemId: _i, ...rest}) => rest)} />
							)}
							{imageMode && <Chip label="Make an image" onRemove={() => setImageMode(false)} />}
						</View>
					)}

					<View style={[styles.inputRow, {backgroundColor: c.surface, borderColor: c.line}]}>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={imageMode ? 'Ask in words' : 'Make an image'}
							accessibilityState={{selected: imageMode}}
							onPress={() => setImageMode(v => !v)}
							hitSlop={8}
							style={styles.inputIcon}
						>
							<ImageIcon size={19} color={imageMode ? c.brandFg : c.muted} strokeWidth={1.8} />
						</Pressable>
						<TextInput
							value={input}
							onChangeText={setInput}
							onSubmitEditing={() => canSend && !busy && send(input, imageMode ? {intent: 'image'} : {})}
							returnKeyType="send"
							blurOnSubmit={false}
							multiline
							placeholder={imageMode ? 'Describe the image' : messages.length ? 'Ask a follow-up' : 'Ask about anything you saved'}
							placeholderTextColor={c.muted}
							accessibilityLabel={messages.length ? 'Ask a follow-up' : 'Ask about anything you saved'}
							style={[styles.input, {color: c.ink}]}
						/>
						{busy ? (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Stop"
								onPress={() => abortRef.current?.abort()}
								style={[styles.send, {backgroundColor: c.brand}]}
							>
								<Square size={14} color={c.onBrand} fill={c.onBrand} />
							</Pressable>
						) : (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel="Send"
								disabled={!canSend}
								onPress={() => send(input, imageMode ? {intent: 'image'} : {})}
								style={[styles.send, {backgroundColor: c.brand, opacity: canSend ? 1 : 0.4}]}
							>
								<ArrowUp size={18} color={c.onBrand} strokeWidth={2} />
							</Pressable>
						)}
					</View>
				</View>
			</KeyboardAvoidingView>

			<RecentChats visible={historyOpen} onClose={() => setHistoryOpen(false)} onOpen={openChat} />
		</SafeAreaView>
	);
}

function IconButton({label, onPress, children}: {label: string; onPress: () => void; children: React.ReactNode}) {
	return (
		<Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={styles.iconButton}>
			{children}
		</Pressable>
	);
}

function Chip({label, onRemove}: {label: string; onRemove: () => void}) {
	const {c} = useStacksTheme();
	return (
		<View style={[styles.chip, {backgroundColor: c.surface, borderColor: c.line}]}>
			<Text numberOfLines={1} style={{fontSize: 12.5, color: c.ink2, flexShrink: 1}}>{label}</Text>
			<Pressable accessibilityRole="button" accessibilityLabel={`Remove ${label}`} onPress={onRemove} hitSlop={10}>
				<X size={13} color={c.muted} />
			</Pressable>
		</View>
	);
}

function EmptyAsk({aboutTitle, onPick}: {aboutTitle: string | null; onPick: (q: string) => void}) {
	const {c, type} = useStacksTheme();
	return (
		<View style={{gap: 14, marginTop: 8}}>
			<Text style={[type.body, {color: c.ink2}]}>
				{aboutTitle ? `Ask anything about “${aboutTitle}”.` : 'Ask a question and Stacks answers from what you saved, with the saves it used.'}
			</Text>
			<View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 8}}>
				{(aboutTitle ? ABOUT_SUGGESTIONS : SUGGESTIONS).map(s => (
					<Pressable
						key={s}
						accessibilityRole="button"
						onPress={() => onPick(s)}
						style={[styles.suggestion, {backgroundColor: c.surface, borderColor: c.line}]}
					>
						<Text style={{fontSize: 13.5, color: c.ink}}>{s}</Text>
					</Pressable>
				))}
			</View>
			<Pressable accessibilityRole="link" onPress={() => router.push('/ask-classic' as any)} style={styles.classicLink} hitSlop={6}>
				<Paperclip size={14} color={c.muted} strokeWidth={1.8} />
				<Text style={{fontSize: 13, color: c.muted}}>Need to attach a file? Use Classic Ask</Text>
			</Pressable>
		</View>
	);
}

function UserBubble({m}: {m: Turn}) {
	const {c} = useStacksTheme();
	return (
		<View style={[styles.userBubble, {backgroundColor: c.brand}]}>
			{m.intent === 'image' && <Text style={{fontSize: 11.5, color: c.onBrand, opacity: 0.8, marginBottom: 2}}>Image</Text>}
			<Text style={{fontSize: 14.5, lineHeight: 21, color: c.onBrand}}>{m.text}</Text>
		</View>
	);
}

function Answer({m, chatId, onRetry}: {m: Turn; chatId: string; onRetry: () => void}) {
	const {c} = useStacksTheme();
	const sources = m.meta.sources ?? [];
	const byN = new Map(sources.map(s => [s.n, s]));
	const shown = m.pending ? [] : sourcesToShow(m.text, sources);
	const err = m.error ? parseAskError(m.error) : null;
	const copy = err ? errorCopy(err) : null;

	const md = {
		body: {color: c.ink, fontSize: 14.5, lineHeight: 22},
		paragraph: {marginTop: 0, marginBottom: 8},
		link: {color: c.brandFg},
		bullet_list: {marginBottom: 6},
		ordered_list: {marginBottom: 6},
		code_inline: {backgroundColor: c.line2, color: c.ink},
		fence: {backgroundColor: c.line2, color: c.ink, borderColor: c.line},
		blockquote: {backgroundColor: c.line2, borderColor: c.line},
		heading1: {fontSize: 20, marginBottom: 6},
		heading2: {fontSize: 18, marginBottom: 6},
		heading3: {fontSize: 16, marginBottom: 4},
	};
	const rules = {
		link: (node: any, children: React.ReactNode) => {
			const href: string = node.attributes?.href ?? '';
			const n = citationNumber(href);
			const source = n !== null ? byN.get(n) : undefined;
			if (source) {
				return (
					<Text
						key={node.key}
						accessibilityRole="link"
						accessibilityLabel={`Source ${n}: ${source.title}`}
						onPress={() => openSave(router, source.id)}
						style={{fontSize: 12, color: c.brandFg, backgroundColor: c.mist}}
					>
						{` ${n} `}
					</Text>
				);
			}
			return (
				<Text key={node.key} style={{color: c.brandFg}} onPress={() => href && openLink({url: href})}>
					{children}
				</Text>
			);
		},
	};

	const waiting = m.pending && !m.text.trim() && !m.meta.image;

	return (
		<View style={{gap: 10}}>
			{waiting && (
				<View style={styles.progress}>
					<ActivityIndicator size="small" color={c.muted} />
					<Text style={{fontSize: 13, color: c.muted}}>{m.meta.imagePending ? 'Making the image…' : statusLabel(m.status)}</Text>
				</View>
			)}
			{!!m.text.trim() && (
				<Markdown style={md} rules={rules} mergeStyle>
					{linkCitations(m.text, sources.length ? Math.max(...sources.map(s => s.n)) : 0)}
				</Markdown>
			)}
			{!!m.meta.image && (
				<Pressable
					accessibilityRole="imagebutton"
					accessibilityLabel={m.meta.imageTitle?.replace(/^AI image:\s*/, '') || 'Generated image'}
					disabled={!m.meta.linkId}
					onPress={() => m.meta.linkId && openSave(router, m.meta.linkId)}
				>
					<Image source={{uri: m.meta.image}} style={[styles.image, {backgroundColor: c.mist}]} resizeMode="cover" />
				</Pressable>
			)}
			{m.awaitingConfirm && (
				<Notice text="This needs your OK before Stacks changes anything. Open the chat on the web to confirm." action="Open on the web" onAction={() => Linking.openURL(WEB_CHAT(chatId))} />
			)}
			{shown.length > 0 && (
				<>
					<Text style={[styles.label, {color: c.muted}]}>From your saves</Text>
					{shown.map(s => <SourceCard key={s.n} s={s} />)}
				</>
			)}
			{copy && copy.text !== '' && (
				<Notice
					text={copy.text}
					action={copy.action === 'retry' ? 'Retry' : copy.action === 'settings' ? 'Open AI keys' : undefined}
					onAction={copy.action === 'retry' ? onRetry : copy.action === 'settings' ? () => Linking.openURL(AI_KEYS_URL) : undefined}
				/>
			)}
		</View>
	);
}

function SourceCard({s}: {s: AskSource}) {
	const {c} = useStacksTheme();
	const meta = sourceMeta(s);
	return (
		<Pressable
			accessibilityRole="link"
			accessibilityLabel={`Source ${s.n}: ${s.title}`}
			onPress={() => openSave(router, s.id)}
			style={({pressed}) => [styles.source, {backgroundColor: c.surface, borderColor: c.line, opacity: pressed ? 0.7 : 1}]}
		>
			<View style={[styles.sourceNum, {backgroundColor: c.mist}]}>
				<Text style={{fontSize: 12, color: c.brandFg}}>{s.n}</Text>
			</View>
			<View style={{flex: 1, minWidth: 0, gap: 2}}>
				<Text numberOfLines={2} style={{fontSize: 13.5, fontWeight: '500', color: c.ink}}>{s.title}</Text>
				{!!meta && <Text numberOfLines={1} style={{fontSize: 12, color: c.muted}}>{meta}</Text>}
			</View>
		</Pressable>
	);
}

function Notice({text, action, onAction}: {text: string; action?: string; onAction?: () => void}) {
	const {c} = useStacksTheme();
	return (
		<View style={[styles.notice, {backgroundColor: c.noticeBg}]}>
			<Text style={{fontSize: 13.5, lineHeight: 19, color: c.noticeFg, flex: 1}}>{text}</Text>
			{action && onAction && (
				<Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
					<Text style={{fontSize: 13.5, fontWeight: '500', color: c.noticeFg, textDecorationLine: 'underline'}}>{action}</Text>
				</Pressable>
			)}
		</View>
	);
}

function RecentChats({visible, onClose, onOpen}: {visible: boolean; onClose: () => void; onOpen: (row: ChatRow) => void}) {
	const {c, type} = useStacksTheme();
	const [page, setPage] = useState(1);
	const q = useQuery<{chats: ChatRow[]}>(QUERY_ASK_CHATS, {
		variables: {page: 1, perPage: CHATS_PAGE},
		skip: !visible,
		fetchPolicy: 'network-only',
		notifyOnNetworkStatusChange: true,
	});
	const [more, setMore] = useState<ChatRow[]>([]);
	const [hasMore, setHasMore] = useState(true);
	useEffect(() => {
		if (!visible) {
			setPage(1);
			setMore([]);
			setHasMore(true);
		}
	}, [visible]);
	const first = q.data?.chats ?? [];
	const seen = new Set<string>();
	const rows = [...first, ...more].filter(r => r?.chat_uuid && !seen.has(r.chat_uuid) && seen.add(r.chat_uuid));
	const canLoadMore = hasMore && first.length >= CHATS_PAGE && !q.loading;

	const loadMore = async () => {
		const next = page + 1;
		try {
			const res = await q.fetchMore({variables: {page: next, perPage: CHATS_PAGE}, updateQuery: prev => prev});
			const got = res.data?.chats ?? [];
			setMore(list => [...list, ...got]);
			setPage(next);
			if (got.length < CHATS_PAGE) setHasMore(false);
		} catch {
			setHasMore(false);
		}
	};

	return (
		<Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
			<View style={{flex: 1, backgroundColor: c.paper}}>
				<View style={[styles.sheetHead, {borderBottomColor: c.line}]}>
					<Text accessibilityRole="header" style={[type.sectionTitle, {color: c.ink, flex: 1}]}>Recent chats</Text>
					<IconButton label="Close" onPress={onClose}>
						<X size={20} color={c.ink2} />
					</IconButton>
				</View>
				<ScrollView contentContainerStyle={{padding: 20, gap: 8}}>
					{q.loading && rows.length === 0 && <ActivityIndicator color={c.muted} />}
					{!q.loading && rows.length === 0 && (
						<Text style={[type.body, {color: c.muted}]}>{q.error ? "Couldn't load your chats. Try again." : 'No chats yet. Ask something and it shows here.'}</Text>
					)}
					{rows.map(r => (
						<Pressable
							key={r.chat_uuid}
							accessibilityRole="button"
							onPress={() => onOpen(r)}
							style={({pressed}) => [styles.chatRow, {backgroundColor: c.surface, borderColor: c.line, opacity: pressed ? 0.7 : 1}]}
						>
							<Text numberOfLines={2} style={{fontSize: 14.5, color: c.ink}}>{chatTitle(r.title)}</Text>
							{!!(r.updated_at || r.created_at) && (
								<Text style={{fontSize: 12, color: c.muted}}>{shortDate(r.updated_at || r.created_at || '')}</Text>
							)}
						</Pressable>
					))}
					{canLoadMore && (
						<Pressable accessibilityRole="button" onPress={loadMore} style={{paddingVertical: 12, alignItems: 'center'}}>
							<Text style={{fontSize: 13.5, color: c.brandFg}}>Show older chats</Text>
						</Pressable>
					)}
					<Pressable
						accessibilityRole="link"
						onPress={() => {
							onClose();
							router.push('/ask-classic' as any);
						}}
						style={[styles.classicLink, {marginTop: 12}]}
					>
						<Paperclip size={14} color={c.muted} strokeWidth={1.8} />
						<Text style={{fontSize: 13, color: c.muted}}>Classic Ask, for file attachments</Text>
					</Pressable>
				</ScrollView>
			</View>
		</Modal>
	);
}

function shortDate(iso: string): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return '';
	const now = new Date();
	return d.toLocaleDateString('en-US', d.getFullYear() === now.getFullYear() ? {month: 'short', day: 'numeric'} : {month: 'short', day: 'numeric', year: 'numeric'});
}

const styles = StyleSheet.create({
	screen: {flex: 1},
	header: {flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8},
	iconButton: {width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19},
	thread: {paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16, gap: 16},
	userBubble: {alignSelf: 'flex-end', maxWidth: '82%', paddingVertical: 10, paddingHorizontal: 14, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderBottomLeftRadius: 18, borderBottomRightRadius: 4},
	progress: {flexDirection: 'row', alignItems: 'center', gap: 8},
	label: {fontSize: 12, letterSpacing: 0.96, textTransform: 'uppercase', marginTop: 4},
	source: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1, borderRadius: 12},
	sourceNum: {width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center'},
	image: {width: '100%', aspectRatio: 1, borderRadius: 12},
	notice: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14},
	bottom: {paddingHorizontal: 20, paddingBottom: 12, paddingTop: 4, gap: 10},
	limit: {paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, gap: 4},
	chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
	chip: {flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1},
	inputRow: {flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 50, paddingLeft: 10, paddingRight: 6, borderRadius: 25, borderWidth: 1},
	inputIcon: {width: 30, height: 30, alignItems: 'center', justifyContent: 'center'},
	input: {flex: 1, fontSize: 15, paddingVertical: Platform.OS === 'ios' ? 14 : 10, maxHeight: 120},
	send: {width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center'},
	suggestion: {paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1},
	classicLink: {flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start'},
	chatRow: {padding: 14, borderWidth: 1, borderRadius: 12, gap: 4},
	sheetHead: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 12, borderBottomWidth: 1},
});
