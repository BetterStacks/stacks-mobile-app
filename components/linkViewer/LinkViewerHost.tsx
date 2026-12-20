/**
 * The link card (lib/linkViewer.ts): a web page that slides up over the app while the app behind
 * scales down, rounds its corners and dims, as in the X app (iOS card presentation).
 *
 * Wraps the app's navigator in app/_layout.tsx so the whole app can scale behind the card. Drag
 * the header down (or the page, when it is scrolled to the top) and the card follows the finger
 * while the app scales back; let go past a quarter of the way or with a flick to close, otherwise
 * it springs back. Reduce Motion: the card fades in and out and the app behind only dims.
 */
import React, {type ComponentRef, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {BackHandler, Platform, Pressable, Share, StyleSheet, Text, useWindowDimensions, View, ActivityIndicator, Linking} from 'react-native';
import Animated, {
	Easing,
	interpolate,
	ReduceMotion,
	runOnJS,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
	withTiming,
	type SharedValue,
} from 'react-native-reanimated';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import {WebView, type WebViewNavigation} from 'react-native-webview';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import * as Clipboard from 'expo-clipboard';
import {Toast} from 'toastify-react-native';
import {Bookmark, BookmarkCheck, Compass, Copy, Ellipsis, Globe, Headphones, Pause, Play, RotateCw, Share as ShareIcon, X} from 'lucide-react-native';
import client from '@/lib/apollo/client';
import {MUTATION_ADD_LINK} from '@/lib/api/graphql/mutations';
import {domainOf, pickTitle, samePage, setLinkViewerListener, staysInViewer, type LinkRequest} from '@/lib/linkViewer';
import {useStacksTheme} from '@/constants/stacksTheme';
import {usePageSpeech} from './usePageSpeech';

const BG_SCALE = 0.93;
const BG_RADIUS = 14;
const DIM = 0.45;
const CARD_RADIUS = 14;
/** Past this share of the way down, letting go closes the card. */
const CLOSE_AT = 0.25;
/** A downward flick this fast (px/s) closes the card wherever it is. */
const CLOSE_VELOCITY = 900;
const SPRING = {damping: 28, stiffness: 260, mass: 0.9, overshootClamping: true};

export function LinkViewerHost({children}: {children: React.ReactNode}) {
	const {height} = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const reduceMotion = useReducedMotion();
	const {c} = useStacksTheme();

	const cardTop = insets.top + (Platform.OS === 'ios' ? 10 : 12);
	const travel = Math.max(1, height - cardTop);

	const [req, setReq] = useState<(LinkRequest & {key: number}) | null>(null);
	const keyRef = useRef(0);
	// translateY of the card: 0 when open, `travel` when off screen.
	const offset = useSharedValue(travel);
	// Card opacity: stays 1 with motion; fades with Reduce Motion.
	const fade = useSharedValue(0);
	const travelSv = useSharedValue(travel);
	useEffect(() => {
		travelSv.set(travel);
	}, [travel, travelSv]);

	const finishClose = useCallback(() => setReq(null), []);

	const open = useCallback(
		(r: LinkRequest) => {
			keyRef.current += 1;
			setReq({...r, key: keyRef.current});
			if (reduceMotion) {
				offset.set(0);
				fade.set(0);
				fade.set(withTiming(1, {duration: 200, reduceMotion: ReduceMotion.Never}));
			} else {
				fade.set(1);
				offset.set(travelSv.get());
				offset.set(withSpring(0, {...SPRING, reduceMotion: ReduceMotion.Never}));
			}
		},
		[fade, offset, reduceMotion, travelSv],
	);

	useEffect(() => setLinkViewerListener(open), [open]);

	const close = useCallback(() => {
		if (reduceMotion) {
			fade.set(withTiming(0, {duration: 180, reduceMotion: ReduceMotion.Never}, done => {
				if (done) runOnJS(finishClose)();
			}));
		} else {
			offset.set(withTiming(travelSv.get(), {duration: 260, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.Never}, done => {
				if (done) runOnJS(finishClose)();
			}));
		}
	}, [fade, finishClose, offset, reduceMotion, travelSv]);

	// How open the card is, 0..1; drives the app behind.
	const progress = (o: number, f: number, t: number) => {
		'worklet';
		return f * Math.min(1, Math.max(0, 1 - o / t));
	};

	const bgStyle = useAnimatedStyle(() => {
		const p = progress(offset.get(), fade.get(), travelSv.get());
		if (reduceMotion) return {transform: [{scale: 1}], borderRadius: 0};
		return {
			transform: [{scale: interpolate(p, [0, 1], [1, BG_SCALE])}],
			borderRadius: p * BG_RADIUS,
		};
	});
	const dimStyle = useAnimatedStyle(() => ({opacity: progress(offset.get(), fade.get(), travelSv.get()) * DIM}));
	const cardStyle = useAnimatedStyle(() => ({
		opacity: fade.get(),
		transform: [{translateY: Math.max(0, offset.get())}],
	}));

	const isOpen = !!req;

	return (
		<View style={styles.root}>
			<Animated.View
				style={[styles.fill, styles.clip, bgStyle]}
				accessibilityElementsHidden={isOpen}
				importantForAccessibility={isOpen ? 'no-hide-descendants' : 'auto'}
			>
				{children}
			</Animated.View>
			<Animated.View pointerEvents={isOpen ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, styles.dim, dimStyle]} />
			{req && (
				<>
					<StatusBar style="light" />
					<Animated.View
						accessibilityViewIsModal
						style={[styles.card, {top: cardTop, height: travel, backgroundColor: c.surface}, cardStyle]}
					>
						<LinkCard
							key={req.key}
							req={req}
							offset={offset}
							travel={travelSv}
							onClose={close}
							bottomInset={insets.bottom}
						/>
					</Animated.View>
				</>
			)}
		</View>
	);
}

type CardProps = {
	req: LinkRequest;
	offset: SharedValue<number>;
	travel: SharedValue<number>;
	onClose: () => void;
	bottomInset: number;
};

function LinkCard({req, offset, travel, onClose, bottomInset}: CardProps) {
	const {c} = useStacksTheme();
	const web = useRef<ComponentRef<typeof WebView>>(null);
	const [url, setUrl] = useState(req.url);
	const urlRef = useRef(req.url);
	const [pageTitle, setPageTitle] = useState('');
	const [canGoBack, setCanGoBack] = useState(false);
	const [saved, setSaved] = useState<{id: string; url: string} | null>(
		req.saveId !== null && req.saveId !== undefined && String(req.saveId) !== '' ? {id: String(req.saveId), url: req.url} : null,
	);
	const savedRef = useRef(saved);
	useEffect(() => {
		savedRef.current = saved;
	}, [saved]);
	const [saving, setSaving] = useState(false);
	const [menuOpen, setMenuOpen] = useState(false);
	const loadProgress = useSharedValue(0.05);
	const barOpacity = useSharedValue(1);
	const atTop = useSharedValue(true);
	const touchStart = useSharedValue({x: 0, y: 0});

	const inject = useCallback((js: string) => web.current?.injectJavaScript(js + '\ntrue;'), []);
	const speech = usePageSpeech(inject);

	const title = pickTitle(pageTitle, req.title, url);
	const domain = domainOf(url);
	// Pages rewrite their own address (redirects, history.pushState: a Pinterest pin becomes /ideas/),
	// so the card counts as "on the saved page" until the reader follows a link somewhere else.
	const [moved, setMoved] = useState(false);
	const loadedOnce = useRef(false);
	const isSaved = !!saved && !moved;

	// Android back: back inside the page first, then close the card.
	useEffect(() => {
		const sub = BackHandler.addEventListener('hardwareBackPress', () => {
			if (menuOpen) {
				setMenuOpen(false);
				return true;
			}
			if (canGoBack) web.current?.goBack();
			else onClose();
			return true;
		});
		return () => sub.remove();
	}, [canGoBack, menuOpen, onClose]);

	// ---- dragging -------------------------------------------------------------------------------
	const release = useCallback(
		(dy: number, vy: number) => {
			'worklet';
			if (dy > travel.get() * CLOSE_AT || vy > CLOSE_VELOCITY) {
				runOnJS(onClose)();
			} else {
				offset.set(withSpring(0, {...SPRING, velocity: vy, reduceMotion: ReduceMotion.Never}));
			}
		},
		[offset, onClose, travel],
	);

	const headerPan = useMemo(
		() =>
			Gesture.Pan()
				.activeOffsetY(6)
				.failOffsetY(-6)
				.onUpdate(e => {
					offset.set(Math.max(0, e.translationY));
				})
				.onEnd(e => release(e.translationY, e.velocityY)),
		[offset, release],
	);

	// The page itself: only a downward drag that starts while it is scrolled to the very top.
	const pagePan = useMemo(
		() =>
			Gesture.Pan()
				.manualActivation(true)
				.onTouchesDown(e => {
					const t = e.allTouches[0];
					if (t) touchStart.set({x: t.absoluteX, y: t.absoluteY});
				})
				.onTouchesMove((e, manager) => {
					const t = e.allTouches[0];
					if (!t || e.allTouches.length > 1 || !atTop.get()) {
						manager.fail();
						return;
					}
					const dy = t.absoluteY - touchStart.get().y;
					const dx = Math.abs(t.absoluteX - touchStart.get().x);
					if (dy > 12 && dy > dx * 1.5) manager.activate();
					else if (dy < -4 || dx > 12) manager.fail();
				})
				.onUpdate(e => {
					offset.set(Math.max(0, e.translationY - 12));
				})
				.onEnd(e => release(e.translationY - 12, e.velocityY)),
		[atTop, offset, release, touchStart],
	);

	// ---- page events ----------------------------------------------------------------------------
	const onNav = useCallback(
		(nav: WebViewNavigation) => {
			setCanGoBack(nav.canGoBack);
			if (!nav.loading) loadedOnce.current = true;
			if (nav.url && staysInViewer(nav.url) && !nav.url.startsWith('about:')) {
				urlRef.current = nav.url;
				setUrl(nav.url);
				// Back on the saved address (the back gesture, Android back).
				if (savedRef.current && samePage(savedRef.current.url, nav.url)) setMoved(false);
			}
			setPageTitle(nav.title ?? '');
		},
		[],
	);

	const onProgress = useCallback(
		(p: number) => {
			loadProgress.set(withTiming(Math.max(0.05, p), {duration: 160}));
			barOpacity.set(p >= 1 ? withTiming(0, {duration: 300}) : 1);
		},
		[barOpacity, loadProgress],
	);
	const barStyle = useAnimatedStyle(() => ({opacity: barOpacity.get(), width: `${loadProgress.get() * 100}%`}));

	const onShouldStart = useCallback((r: {url: string; isTopFrame?: boolean; navigationType?: string}) => {
		if (staysInViewer(r.url)) {
			// The reader went to another page: a link tap or form (iOS says so; Android only asks for top-level loads).
			const userNav = Platform.OS === 'ios' ? r.navigationType === 'click' || r.navigationType === 'formsubmit' : true;
			if (r.isTopFrame !== false && loadedOnce.current && userNav && !samePage(r.url, urlRef.current)) {
				setMoved(true);
				speech.reset();
			}
			return true;
		}
		// mailto:, tel:, app links the reader tapped: hand them to the system (never for a frame inside the page).
		// iOS tells us whether the reader tapped; a page can't bounce people into another app on its own there.
		const tapped = Platform.OS === 'ios' ? r.navigationType === 'click' : true;
		if (r.isTopFrame !== false && tapped) Linking.openURL(r.url).catch(() => {});
		return false;
	}, [speech]);

	// ---- actions --------------------------------------------------------------------------------
	const save = useCallback(async () => {
		if (isSaved) {
			Toast.info('Already in your Stacks', 'bottom');
			return;
		}
		if (saving) return;
		setSaving(true);
		const target = url;
		try {
			const res = await client.mutate<{add_link: {id: string}}>({mutation: MUTATION_ADD_LINK, variables: {target_url: target}});
			const id = res.data?.add_link?.id;
			if (!id) throw new Error('no id');
			setSaved({id: String(id), url: target});
			setMoved(false);
			Toast.success('Saved to Stacks', 'bottom');
			setTimeout(() => {
				client
					.refetchQueries({include: ['QUERY_LINKS', 'QUERY_STACKS', 'QUERY_DOMAIN_LINKS', 'QUERY_DOMAIN_LINKS_BY_STACKID', 'QUERY_STACK_LINKS', 'QUERY_LATEST_SAVES', 'QUERY_RECENT_LINKS']})
					.catch(() => {});
			}, 5000);
		} catch {
			Toast.error("Couldn't save this page", 'bottom');
		} finally {
			setSaving(false);
		}
	}, [isSaved, saving, url]);

	const share = useCallback(() => {
		// Android ignores `url`; the address goes in the message there.
		Share.share(Platform.OS === 'ios' ? {url, title} : {message: url, title}).catch(() => {});
	}, [title, url]);

	const openInBrowser = useCallback(() => {
		Linking.openURL(url).catch(() => Toast.error("Couldn't open the browser", 'bottom'));
	}, [url]);

	const reload = useCallback(() => web.current?.reload(), []);
	const copyLink = useCallback(() => {
		Clipboard.setStringAsync(url).then(() => Toast.success('Link copied', 'bottom')).catch(() => {});
	}, [url]);
	const pick = (fn: () => void) => {
		setMenuOpen(false);
		fn();
	};

	const iconColor = c.ink;
	const BrowserIcon = Platform.OS === 'ios' ? Compass : Globe;

	return (
		<View style={styles.flex}>
			<GestureDetector gesture={headerPan}>
				<View style={[styles.header, {borderBottomColor: c.line2, backgroundColor: c.surface}]}>
					<View style={[styles.grabber, {backgroundColor: c.line}]} />
					<View style={styles.headerRow}>
						<IconBtn label="Close" onPress={onClose}>
							<X size={22} color={iconColor} strokeWidth={2} />
						</IconBtn>
						<View style={styles.titleBox}>
							<Text numberOfLines={1} style={[styles.title, {color: c.ink}]}>{title}</Text>
							{!!domain && <Text numberOfLines={1} style={[styles.domain, {color: c.muted}]}>{domain}</Text>}
						</View>
						<IconBtn label={isSaved ? 'Saved to Stacks' : 'Save to Stacks'} onPress={save} selected={isSaved}>
							{saving ? (
								<ActivityIndicator size="small" color={c.brandFg} />
							) : isSaved ? (
								<BookmarkCheck size={21} color={c.brandFg} fill={c.brandFg} stroke={c.surface} strokeWidth={1.6} />
							) : (
								<Bookmark size={21} color={iconColor} strokeWidth={1.8} />
							)}
						</IconBtn>
						<IconBtn label="Share" onPress={share}>
							<ShareIcon size={20} color={iconColor} strokeWidth={1.8} />
						</IconBtn>
						<IconBtn label={Platform.OS === 'ios' ? 'Open in Safari' : 'Open in browser'} onPress={openInBrowser}>
							<BrowserIcon size={21} color={iconColor} strokeWidth={1.8} />
						</IconBtn>
						<IconBtn label="More" onPress={() => setMenuOpen(v => !v)}>
							<Ellipsis size={22} color={iconColor} strokeWidth={2} />
						</IconBtn>
					</View>
					<Animated.View style={[styles.bar, {backgroundColor: c.brandFg}, barStyle]} />
				</View>
			</GestureDetector>

			<GestureDetector gesture={pagePan}>
				<View style={styles.flex} collapsable={false}>
					<WebView
						ref={web}
						source={{uri: req.url}}
						style={[styles.flex, {backgroundColor: c.surface}]}
						onNavigationStateChange={onNav}
						onLoadProgress={e => onProgress(e.nativeEvent.progress)}
						onScroll={(e: {nativeEvent: {contentOffset: {y: number}}}) => {
							atTop.set(e.nativeEvent.contentOffset.y <= 0.5);
						}}
						onMessage={e => speech.onMessage(e.nativeEvent.data)}
						// Every scheme reaches onShouldStart (the default list would hand about:srcdoc frames to Linking).
						originWhitelist={['*']}
						onShouldStartLoadWithRequest={onShouldStart}
						setSupportMultipleWindows={false}
						allowsInlineMediaPlayback
						allowsBackForwardNavigationGestures
						pullToRefreshEnabled={false}
						bounces={false}
						overScrollMode="never"
					/>
				</View>
			</GestureDetector>

			{speech.state !== 'off' && (
				<View style={[styles.player, {bottom: bottomInset + 12, backgroundColor: c.paper, borderColor: c.line}]}>
					<Headphones size={20} color={c.brandFg} strokeWidth={1.8} />
					<View style={styles.flex}>
						<Text numberOfLines={1} style={[styles.title, {color: c.ink}]}>{title}</Text>
						<Text numberOfLines={1} style={[styles.domain, {color: c.muted}]}>
							{speech.state === 'reading' ? 'Getting the page text…' : speech.state === 'failed' ? "Couldn't read this page" : speech.state === 'speaking' ? 'Listening' : 'Paused'}
						</Text>
					</View>
					{speech.state === 'reading' ? (
						<ActivityIndicator size="small" color={c.brandFg} />
					) : speech.state !== 'failed' ? (
						<IconBtn label={speech.state === 'speaking' ? 'Pause' : 'Play'} onPress={speech.state === 'speaking' ? speech.pause : speech.play}>
							{speech.state === 'speaking' ? <Pause size={20} color={c.ink} /> : <Play size={20} color={c.ink} />}
						</IconBtn>
					) : null}
					<IconBtn label="Stop listening" onPress={speech.close}>
						<X size={18} color={c.muted} />
					</IconBtn>
				</View>
			)}

			{menuOpen && (
				<>
					<Pressable accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} />
					<View style={[styles.menu, {backgroundColor: c.surface, borderColor: c.line}]}>
						<MenuRow label="Listen" onPress={() => pick(speech.play)} icon={<Headphones size={18} color={c.ink} strokeWidth={1.8} />} color={c.ink} />
						<MenuRow label="Reload" onPress={() => pick(reload)} icon={<RotateCw size={18} color={c.ink} strokeWidth={1.8} />} color={c.ink} />
						<MenuRow
							label="Copy link"
							onPress={() => pick(copyLink)}
							icon={<Copy size={18} color={c.ink} strokeWidth={1.8} />}
							color={c.ink}
						/>
					</View>
				</>
			)}
		</View>
	);
}

function IconBtn({label, onPress, children, selected}: {label: string; onPress: () => void; children: React.ReactNode; selected?: boolean}) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={selected === undefined ? undefined : {selected}}
			onPress={onPress}
			hitSlop={4}
			style={({pressed}) => [styles.iconBtn, pressed && {opacity: 0.5}]}
		>
			{children}
		</Pressable>
	);
}

function MenuRow({label, icon, onPress, color}: {label: string; icon: React.ReactNode; onPress: () => void; color: string}) {
	return (
		<Pressable accessibilityRole="button" onPress={onPress} style={({pressed}) => [styles.menuRow, pressed && {opacity: 0.6}]}>
			{icon}
			<Text style={[styles.menuLabel, {color}]}>{label}</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	root: {flex: 1, backgroundColor: '#000'},
	fill: {flex: 1},
	clip: {overflow: 'hidden'},
	dim: {backgroundColor: '#000'},
	flex: {flex: 1},
	card: {
		position: 'absolute',
		left: 0,
		right: 0,
		borderTopLeftRadius: CARD_RADIUS,
		borderTopRightRadius: CARD_RADIUS,
		overflow: 'hidden',
	},
	header: {paddingTop: 6, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth},
	grabber: {alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: 4},
	headerRow: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, gap: 2},
	titleBox: {flex: 1, minWidth: 0, paddingHorizontal: 4},
	title: {fontSize: 15, fontWeight: '600'},
	domain: {fontSize: 12, marginTop: 1},
	iconBtn: {width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19},
	bar: {position: 'absolute', left: 0, bottom: 0, height: 2},
	player: {
		position: 'absolute',
		left: 12,
		right: 12,
		flexDirection: 'row',
		alignItems: 'center',
		gap: 10,
		paddingLeft: 14,
		paddingRight: 4,
		paddingVertical: 6,
		borderRadius: 16,
		borderWidth: StyleSheet.hairlineWidth,
		shadowColor: '#000',
		shadowOpacity: 0.12,
		shadowRadius: 10,
		shadowOffset: {width: 0, height: 3},
		elevation: 8,
	},
	menu: {
		position: 'absolute',
		top: 58,
		right: 8,
		minWidth: 180,
		borderRadius: 12,
		borderWidth: StyleSheet.hairlineWidth,
		paddingVertical: 4,
		shadowColor: '#000',
		shadowOpacity: 0.15,
		shadowRadius: 12,
		shadowOffset: {width: 0, height: 4},
		elevation: 10,
	},
	menuRow: {flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11},
	menuLabel: {fontSize: 15},
});
