/**
 * The link viewer (lib/linkViewer.ts), as in the X app's in-app browser: the web page fills the
 * screen and the tapped save card flies down into a dock at the bottom, floating over the page.
 * Swipe the dock up (or tap it) for the save's detail over the page; swipe down to dock it again.
 * The page stays loaded the whole time. Close (X, Android back, a downward flick on the dock) and
 * the card flies back to where it was tapped. Reduce Motion: page and card crossfade instead.
 *
 * Mounted around the navigator in app/_layout.tsx.
 */
import React, {type ComponentRef, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, BackHandler, Image, Linking, Platform, Pressable, Share, StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import Animated, {
	Easing,
	ReduceMotion,
	runOnJS,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withSpring,
	withTiming,
} from 'react-native-reanimated';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import {WebView, type WebViewNavigation} from 'react-native-webview';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {usePathname} from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import {Toast} from 'toastify-react-native';
import {Bookmark, BookmarkCheck, ChevronUp, Compass, Copy, Ellipsis, Globe, Headphones, Pause, Play, RotateCw, Share as ShareIcon, X} from 'lucide-react-native';
import client from '@/lib/apollo/client';
import {MUTATION_ADD_LINK} from '@/lib/api/graphql/mutations';
import {domainOf, pickTitle, samePage, setLinkViewerListener, staysInViewer, type DockSave, type LinkRequest} from '@/lib/linkViewer';
import {useStacksTheme} from '@/constants/stacksTheme';
import {HeartButton, useHearts} from '@/components/save/HeartButton';
import SaveDetailScreen from '@/app/save/[id]';
import {usePageSpeech} from './usePageSpeech';

const DOCK_H = 76;
const DOCK_GAP = 12;
const CARD_RADIUS = 16;
const SPRING = {damping: 30, stiffness: 280, mass: 0.9, overshootClamping: true, reduceMotion: ReduceMotion.Never};
const FLY = {duration: 320, easing: Easing.bezier(0.2, 0.8, 0.2, 1), reduceMotion: ReduceMotion.Never};
const FADE = {duration: 200, reduceMotion: ReduceMotion.Never};

type Req = LinkRequest & {key: number};

export function LinkViewerHost({children}: {children: React.ReactNode}) {
	const [req, setReq] = useState<Req | null>(null);
	const keyRef = useRef(0);
	useEffect(
		() =>
			setLinkViewerListener(r => {
				keyRef.current += 1;
				setReq({...r, key: keyRef.current});
			}),
		[],
	);
	// Something inside the viewer navigated (Ask about this, a collection, the page editor): get out of the way.
	const pathname = usePathname();
	const lastPath = useRef(pathname);
	useEffect(() => {
		if (lastPath.current !== pathname) {
			lastPath.current = pathname;
			setReq(null);
		}
	}, [pathname]);
	const done = useCallback(() => setReq(null), []);
	return (
		<View style={styles.flex}>
			<View style={styles.flex} accessibilityElementsHidden={!!req} importantForAccessibility={req ? 'no-hide-descendants' : 'auto'}>
				{children}
			</View>
			{req && <LinkViewer key={req.key} req={req} onDone={done} />}
		</View>
	);
}

type Box = {x: number; y: number; w: number; h: number};
const lerp = (a: number, b: number, t: number) => {
	'worklet';
	return a + (b - a) * t;
};

function LinkViewer({req, onDone}: {req: Req; onDone: () => void}) {
	const {width: W, height: H} = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const reduceMotion = useReducedMotion();
	const {c, isDark} = useStacksTheme();

	// ---- geometry ---------------------------------------------------------------------------------
	const dock: Box = {x: DOCK_GAP, y: H - insets.bottom - DOCK_GAP - DOCK_H, w: W - DOCK_GAP * 2, h: DOCK_H};
	const full: Box = {x: 0, y: insets.top + 8, w: W, h: H - insets.top - 8};
	const from: Box = req.from ? {x: req.from.x, y: req.from.y, w: req.from.width, h: req.from.height} : {...dock, y: H + 16};
	const dockSv = useSharedValue(dock);
	const fullSv = useSharedValue(full);
	const fromSv = useSharedValue(from);
	useEffect(() => {
		dockSv.set({x: DOCK_GAP, y: H - insets.bottom - DOCK_GAP - DOCK_H, w: W - DOCK_GAP * 2, h: DOCK_H});
		fullSv.set({x: 0, y: insets.top + 8, w: W, h: H - insets.top - 8});
	}, [H, W, insets.bottom, insets.top, dockSv, fullSv]);

	const fly = useSharedValue(reduceMotion ? 1 : 0); // 0: at the tapped card, 1: docked
	const expand = useSharedValue(0); // 0: docked, 1: the detail over the page
	const dragY = useSharedValue(0); // the dock following a downward drag
	const cardFade = useSharedValue(reduceMotion ? 0 : 1);
	const pageIn = useSharedValue(0);

	const [expanded, setExpanded] = useState(false);
	const [detailMounted, setDetailMounted] = useState(false);
	const closing = useSharedValue(false);

	useEffect(() => {
		pageIn.set(withTiming(1, {duration: 240, reduceMotion: ReduceMotion.Never}));
		if (reduceMotion) cardFade.set(withTiming(1, FADE));
		else fly.set(withTiming(1, FLY));
	}, [cardFade, fly, pageIn, reduceMotion]);

	const close = useCallback(() => {
		if (closing.get()) return;
		closing.set(true);
		setExpanded(false);
		const finish = (ok?: boolean) => {
			'worklet';
			if (ok) runOnJS(onDone)();
		};
		pageIn.set(withTiming(0, {duration: 260, reduceMotion: ReduceMotion.Never}));
		if (reduceMotion) {
			cardFade.set(withTiming(0, FADE, finish));
		} else {
			dragY.set(withTiming(0, FLY));
			expand.set(withTiming(0, FLY));
			fly.set(withTiming(0, FLY, finish));
		}
	}, [cardFade, closing, dragY, expand, fly, onDone, pageIn, reduceMotion]);

	const settle = useCallback(
		(open: boolean, velocity = 0) => {
			'worklet';
			expand.set(withSpring(open ? 1 : 0, {...SPRING, velocity}));
			runOnJS(setExpanded)(open);
		},
		[expand],
	);
	// The same, from the JS side (taps, back, the detail's buttons).
	const setOpen = useCallback(
		(open: boolean) => {
			if (open) setDetailMounted(true);
			expand.set(withSpring(open ? 1 : 0, SPRING));
			setExpanded(open);
		},
		[expand],
	);
	const openDetail = useCallback(() => setOpen(true), [setOpen]);
	const showPage = useCallback(() => setOpen(false), [setOpen]);

	const cardStyle = useAnimatedStyle(() => {
		const D = dockSv.get();
		const F = fullSv.get();
		const S = fromSv.get();
		const e = expand.get();
		const t = fly.get();
		const tx = lerp(D.x, F.x, e);
		const ty = lerp(D.y, F.y, e) + Math.max(0, dragY.get());
		const tw = lerp(D.w, F.w, e);
		const th = lerp(D.h, F.h, e);
		return {
			left: lerp(S.x, tx, t),
			top: lerp(S.y, ty, t),
			width: lerp(S.w, tw, t),
			height: lerp(S.h, th, t),
			opacity: cardFade.get(),
			borderBottomLeftRadius: lerp(CARD_RADIUS, 0, e),
			borderBottomRightRadius: lerp(CARD_RADIUS, 0, e),
		};
	});
	const pageStyle = useAnimatedStyle(() => ({opacity: pageIn.get()}));
	const scrimStyle = useAnimatedStyle(() => ({opacity: expand.get() * 0.35}));
	const dockContentStyle = useAnimatedStyle(() => ({opacity: Math.max(0, 1 - expand.get() * 2.5)}));
	const detailStyle = useAnimatedStyle(() => ({opacity: Math.min(1, Math.max(0, expand.get() * 2 - 0.4))}));

	// ---- the save shown in the dock -----------------------------------------------------------------
	const [dockSave, setDockSave] = useState<DockSave | null>(
		req.save ?? (req.saveId !== null && req.saveId !== undefined && String(req.saveId) !== '' ? {id: req.saveId, title: req.title} : null),
	);
	const canExpand = !!dockSave;

	// Swipe the dock up for the detail, down to put it back; a downward flick on the dock closes.
	const makePan = useCallback(
		() =>
			Gesture.Pan()
				.activeOffsetY([-8, 8])
				.failOffsetX([-24, 24])
				.onStart(() => {
					if (canExpand) runOnJS(setDetailMounted)(true);
				})
				.onUpdate(ev => {
					const D = dockSv.get();
					const F = fullSv.get();
					const dist = Math.max(1, D.y - F.y);
					if (!expanded && ev.translationY > 0) {
						dragY.set(ev.translationY * 0.6);
						return;
					}
					if (!canExpand) return;
					const base = expanded ? 1 : 0;
					expand.set(Math.min(1, Math.max(0, base - ev.translationY / dist)));
				})
				.onEnd(ev => {
					if (!expanded && ev.translationY > 0) {
						if (ev.translationY > 70 || ev.velocityY > 900) runOnJS(close)();
						else dragY.set(withSpring(0, SPRING));
						return;
					}
					if (!canExpand) return;
					const e = expand.get();
					const vy = ev.velocityY;
					const open = vy < -700 ? true : vy > 700 ? false : e > 0.5;
					settle(open, 0);
				}),
		[canExpand, close, dockSv, dragY, expand, expanded, fullSv, settle],
	);
	const dockPan = useMemo(() => makePan(), [makePan]);
	const grabPan = useMemo(() => makePan(), [makePan]);

	// ---- the page -----------------------------------------------------------------------------------
	const web = useRef<ComponentRef<typeof WebView>>(null);
	const [url, setUrl] = useState(req.url);
	const urlRef = useRef(req.url);
	const [pageTitle, setPageTitle] = useState('');
	const [canGoBack, setCanGoBack] = useState(false);
	const [menuOpen, setMenuOpen] = useState(false);
	const loadProgress = useSharedValue(0.05);
	const barOpacity = useSharedValue(1);
	const loadedOnce = useRef(false);

	// The saved address. Pages rewrite their own address (redirects, history.pushState: a Pinterest
	// pin becomes /ideas/), so the page counts as saved until the reader follows a link elsewhere.
	const [saved, setSaved] = useState<{id: string; url: string} | null>(dockSave ? {id: String(dockSave.id), url: req.url} : null);
	const savedRef = useRef(saved);
	useEffect(() => {
		savedRef.current = saved;
	}, [saved]);
	const [moved, setMoved] = useState(false);
	const [saving, setSaving] = useState(false);
	const isSaved = !!saved && !moved;

	const inject = useCallback((js: string) => web.current?.injectJavaScript(js + '\ntrue;'), []);
	const speech = usePageSpeech(inject);

	const title = pickTitle(pageTitle, moved ? null : req.title, url);
	const domain = domainOf(url);

	useEffect(() => {
		const sub = BackHandler.addEventListener('hardwareBackPress', () => {
			if (menuOpen) setMenuOpen(false);
			else if (expanded) showPage();
			else if (canGoBack) web.current?.goBack();
			else close();
			return true;
		});
		return () => sub.remove();
	}, [canGoBack, close, expanded, menuOpen, showPage]);

	const onNav = useCallback((nav: WebViewNavigation) => {
		setCanGoBack(nav.canGoBack);
		if (!nav.loading) loadedOnce.current = true;
		if (nav.url && staysInViewer(nav.url) && !nav.url.startsWith('about:')) {
			urlRef.current = nav.url;
			setUrl(nav.url);
			if (savedRef.current && samePage(savedRef.current.url, nav.url)) setMoved(false);
		}
		setPageTitle(nav.title ?? '');
	}, []);

	const onProgress = useCallback(
		(p: number) => {
			loadProgress.set(withTiming(Math.max(0.05, p), {duration: 160}));
			barOpacity.set(p >= 1 ? withTiming(0, {duration: 300}) : 1);
		},
		[barOpacity, loadProgress],
	);
	const barStyle = useAnimatedStyle(() => ({opacity: barOpacity.get(), width: `${loadProgress.get() * 100}%`}));

	const onShouldStart = useCallback(
		(r: {url: string; isTopFrame?: boolean; navigationType?: string}) => {
			if (staysInViewer(r.url)) {
				// The reader went to another page: a link tap or form (iOS says so; Android only asks for top-level loads).
				const userNav = Platform.OS === 'ios' ? r.navigationType === 'click' || r.navigationType === 'formsubmit' : true;
				if (r.isTopFrame !== false && loadedOnce.current && userNav && !samePage(r.url, urlRef.current)) {
					setMoved(true);
					speech.reset();
				}
				return true;
			}
			// mailto:, tel:, app links the reader tapped go to the system (never for a frame inside the page).
			// iOS tells us whether the reader tapped; a page can't bounce people into another app on its own there.
			const tapped = Platform.OS === 'ios' ? r.navigationType === 'click' : true;
			if (r.isTopFrame !== false && tapped) Linking.openURL(r.url).catch(() => {});
			return false;
		},
		[speech],
	);

	// ---- actions ----------------------------------------------------------------------------------
	const save = useCallback(async () => {
		if (isSaved) {
			Toast.info('Already in your Stacks', 'bottom');
			return;
		}
		if (saving) return;
		setSaving(true);
		const target = url;
		try {
			const res = await client.mutate<{add_link: {id: string; title?: string | null; image_url?: string | null}}>({
				mutation: MUTATION_ADD_LINK,
				variables: {target_url: target},
			});
			const added = res.data?.add_link;
			if (!added?.id) throw new Error('no id');
			setSaved({id: String(added.id), url: target});
			setMoved(false);
			if (!dockSave || moved) setDockSave({id: added.id, title: added.title || title, image_url: added.image_url, heart_count: 0});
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
	}, [dockSave, isSaved, moved, saving, title, url]);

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

	// The detail mounts a moment after opening (its queries and layout stay out of the fly-in).
	useEffect(() => {
		if (!canExpand) return;
		const t = setTimeout(() => setDetailMounted(true), 600);
		return () => clearTimeout(t);
	}, [canExpand]);

	const embedded = useMemo(() => (dockSave ? {id: String(dockSave.id), onBack: close, onShowPage: showPage} : undefined), [close, dockSave, showPage]);

	const BrowserIcon = Platform.OS === 'ios' ? Compass : Globe;
	const dockBottomSpace = DOCK_H + DOCK_GAP * 2 + insets.bottom;

	return (
		<View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
			<StatusBar style={isDark ? 'light' : 'dark'} />

			{/* The page, full screen */}
			<Animated.View style={[StyleSheet.absoluteFill, {backgroundColor: c.surface}, pageStyle]}>
				<View style={[styles.bar, {paddingTop: insets.top, borderBottomColor: c.line2, backgroundColor: c.surface}]}>
					<View style={styles.barRow}>
						<IconBtn label="Close" onPress={close}>
							<X size={22} color={c.ink} strokeWidth={2} />
						</IconBtn>
						<View style={styles.titleBox}>
							<Text numberOfLines={1} style={[styles.title, {color: c.ink}]}>{title}</Text>
							{!!domain && <Text numberOfLines={1} style={[styles.domain, {color: c.muted}]}>{domain}</Text>}
						</View>
						{moved && !isSaved && (
							<IconBtn label="Save to Stacks" onPress={save}>
								{saving ? <ActivityIndicator size="small" color={c.brandFg} /> : <Bookmark size={21} color={c.ink} strokeWidth={1.8} />}
							</IconBtn>
						)}
						<IconBtn label="Share" onPress={share}>
							<ShareIcon size={20} color={c.ink} strokeWidth={1.8} />
						</IconBtn>
						<IconBtn label={Platform.OS === 'ios' ? 'Open in Safari' : 'Open in browser'} onPress={openInBrowser}>
							<BrowserIcon size={21} color={c.ink} strokeWidth={1.8} />
						</IconBtn>
						<IconBtn label="More" onPress={() => setMenuOpen(v => !v)}>
							<Ellipsis size={22} color={c.ink} strokeWidth={2} />
						</IconBtn>
					</View>
					<Animated.View style={[styles.progress, {backgroundColor: c.brandFg}, barStyle]} />
				</View>
				<WebView
					ref={web}
					source={{uri: req.url}}
					style={[styles.flex, {backgroundColor: c.surface}]}
					onNavigationStateChange={onNav}
					onLoadProgress={e => onProgress(e.nativeEvent.progress)}
					onMessage={e => speech.onMessage(e.nativeEvent.data)}
					// Every scheme reaches onShouldStart (the default list would hand about:srcdoc frames to Linking).
					originWhitelist={['*']}
					onShouldStartLoadWithRequest={onShouldStart}
					setSupportMultipleWindows={false}
					allowsInlineMediaPlayback
					allowsBackForwardNavigationGestures
					// The end of the page can scroll clear of the dock.
					contentInset={{bottom: dockBottomSpace}}
					automaticallyAdjustContentInsets={false}
				/>
			</Animated.View>

			{speech.state !== 'off' && (
				<View style={[styles.player, {bottom: dockBottomSpace, backgroundColor: c.paper, borderColor: c.line}]}>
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

			{/* Behind the expanded detail, the page dims a little. */}
			<Animated.View pointerEvents={expanded ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}>
				<Pressable accessibilityLabel="Show the page" style={styles.flex} onPress={showPage} />
			</Animated.View>

			{/* The card: docked at the bottom, or expanded into the save's detail. */}
			<Animated.View style={[styles.card, {backgroundColor: c.surface, borderColor: c.line}, cardStyle]}>
				<Animated.View style={[styles.detail, {height: full.h, width: W}, detailStyle]} pointerEvents={expanded ? 'auto' : 'none'}>
					<GestureDetector gesture={grabPan}>
						<View style={[styles.grabZone, {backgroundColor: c.paper}]}>
							<View style={[styles.grabber, {backgroundColor: c.line}]} />
						</View>
					</GestureDetector>
					<View style={[styles.flex, {backgroundColor: c.paper}]}>{detailMounted && embedded && <SaveDetailScreen embedded={embedded} />}</View>
				</Animated.View>

				<GestureDetector gesture={dockPan}>
					<Animated.View style={[styles.dock, {width: dock.w}, dockContentStyle]} pointerEvents={expanded ? 'none' : 'auto'}>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={canExpand ? `${dockSave?.title || title}. Open in Stacks` : title}
							onPress={canExpand ? openDetail : undefined}
							style={styles.dockMain}
						>
							<Thumb uri={dockSave?.image_url} domain={domainOf(req.url)} />
							<View style={styles.flex}>
								<Text numberOfLines={2} style={[styles.dockTitle, {color: c.ink}]}>
									{(dockSave?.title || '').trim() || pickTitle(null, req.title, req.url)}
								</Text>
								<Text numberOfLines={1} style={[styles.domain, {color: c.muted}]}>
									{domainOf(req.url)}
									{canExpand ? ' · Swipe up for details' : ''}
								</Text>
							</View>
						</Pressable>
						{dockSave ? (
							<DockHeart save={dockSave} />
						) : (
							<IconBtn label="Save to Stacks" onPress={save}>
								{saving ? <ActivityIndicator size="small" color={c.brandFg} /> : isSaved ? <BookmarkCheck size={21} color={c.brandFg} /> : <Bookmark size={21} color={c.ink} strokeWidth={1.8} />}
							</IconBtn>
						)}
						{canExpand && (
							<IconBtn label="Open in Stacks" onPress={openDetail}>
								<ChevronUp size={22} color={c.ink} strokeWidth={2} />
							</IconBtn>
						)}
					</Animated.View>
				</GestureDetector>
			</Animated.View>

			{menuOpen && (
				<>
					<Pressable accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} />
					<View style={[styles.menu, {top: insets.top + 50, backgroundColor: c.surface, borderColor: c.line}]}>
						<MenuRow label="Listen" onPress={() => pick(speech.play)} icon={<Headphones size={18} color={c.ink} strokeWidth={1.8} />} color={c.ink} />
						<MenuRow label="Reload" onPress={() => pick(reload)} icon={<RotateCw size={18} color={c.ink} strokeWidth={1.8} />} color={c.ink} />
						<MenuRow label="Copy link" onPress={() => pick(copyLink)} icon={<Copy size={18} color={c.ink} strokeWidth={1.8} />} color={c.ink} />
					</View>
				</>
			)}
		</View>
	);
}

function DockHeart({save}: {save: DockSave}) {
	const {count, tap} = useHearts(String(save.id), save.heart_count ?? 0);
	return (
		<View style={styles.iconBtn}>
			<HeartButton count={count} onTap={tap} />
		</View>
	);
}

function Thumb({uri, domain}: {uri?: string | null; domain: string}) {
	const {c} = useStacksTheme();
	const [failed, setFailed] = useState(false);
	const src = !failed && uri ? uri : domain ? `https://www.google.com/s2/favicons?domain=${domain}&sz=128` : null;
	return (
		<View style={[styles.thumb, {backgroundColor: c.mist}]}>
			{src && <Image source={{uri: src}} style={uri && !failed ? styles.thumbImg : styles.favicon} resizeMode="cover" onError={() => setFailed(true)} />}
		</View>
	);
}

function IconBtn({label, onPress, children}: {label: string; onPress: () => void; children: React.ReactNode}) {
	return (
		<Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} style={({pressed}) => [styles.iconBtn, pressed && {opacity: 0.5}]}>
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
	flex: {flex: 1},
	bar: {borderBottomWidth: StyleSheet.hairlineWidth},
	barRow: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 4, gap: 2},
	titleBox: {flex: 1, minWidth: 0, paddingHorizontal: 4},
	title: {fontSize: 15, fontWeight: '600'},
	domain: {fontSize: 12, marginTop: 1},
	iconBtn: {width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19},
	progress: {position: 'absolute', left: 0, bottom: 0, height: 2},
	scrim: {backgroundColor: '#000'},
	card: {
		position: 'absolute',
		overflow: 'hidden',
		borderTopLeftRadius: CARD_RADIUS,
		borderTopRightRadius: CARD_RADIUS,
		borderWidth: StyleSheet.hairlineWidth,
		shadowColor: '#000',
		shadowOpacity: 0.18,
		shadowRadius: 14,
		shadowOffset: {width: 0, height: 4},
		elevation: 12,
	},
	detail: {position: 'absolute', left: 0, top: 0},
	grabZone: {height: 22, alignItems: 'center', justifyContent: 'center'},
	grabber: {width: 36, height: 5, borderRadius: 3},
	dock: {position: 'absolute', left: 0, top: 0, height: DOCK_H, flexDirection: 'row', alignItems: 'center', paddingLeft: 10, paddingRight: 4, gap: 2},
	dockMain: {flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10},
	dockTitle: {fontSize: 14, fontWeight: '600', lineHeight: 18},
	thumb: {width: 52, height: 52, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center'},
	thumbImg: {width: 52, height: 52},
	favicon: {width: 26, height: 26, borderRadius: 4},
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
		elevation: 8,
	},
	menu: {
		position: 'absolute',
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
