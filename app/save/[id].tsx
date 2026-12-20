import React, {useMemo, useState} from 'react';
import {ActivityIndicator, Alert, Image, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View} from 'react-native';
import {SafeAreaView, useSafeAreaInsets} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {useLocalSearchParams, useRouter} from 'expo-router';
import {gql, useApolloClient, useMutation, useQuery} from '@apollo/client';
import {Bell, ChevronLeft, Copy, ExternalLink, EyeOff, Eye, Ellipsis, FileText, FolderPlus, Heart, Share as ShareIcon, Tag, Trash2} from 'lucide-react-native';
import {Toast} from 'toastify-react-native';
import {openLink} from '@/lib/linkViewer';
import * as Clipboard from 'expo-clipboard';
import Markdown from 'react-native-markdown-display';

import {useStacksTheme} from '@/constants/stacksTheme';
import {QUERY_ME_ID, QUERY_RECALL_EXCLUSIONS, QUERY_SAVE_DETAIL, QUERY_SAVE_DETAIL_EXTRAS} from '@/lib/api/graphql/queries';
import {MUTATION_DELETE_LINK, MUTATION_SET_RECALL_EXCLUSION} from '@/lib/api/graphql/mutations';
import {domainExclusionLabel, isExcluded, recallDomain, supportedExclusions} from '@/lib/recall/exclusions';
import {setIsReminderModalVisible} from '@/lib/apollo/store/handlers';
import {displayTitle} from '@/lib/saves';
import {askAboutRoute} from '@/lib/navigation/openSave';
import {heartFlames} from '@/lib/hearts';
import {fileRoute, isOfficeUpload} from '@/lib/officeDocs';
import {
	bodyText,
	bodyIsMarkdown,
	readerMarkdown,
	buildChips,
	detailKind,
	inShort,
	isWebUrl,
	metaLine,
	originalUrl,
	SaveDetail,
	shareUrl,
	whyNote,
} from '@/lib/saveDetail';
import {HeartButton, useHearts} from '@/components/save/HeartButton';
import {Sheet, SheetRow} from '@/components/save/Sheet';
import {CollectionPicker} from '@/components/save/CollectionPicker';
import {TagEditor} from '@/components/save/TagEditor';

/** Lets one sheet finish closing before the next modal opens (iOS shows only one at a time). */
const SHEET_GAP_MS = 350;

/** What the list row already put in the cache, to still offer Open original when the detail fails. */
const SAVE_FALLBACK = gql`
	fragment SaveFallback on Link {
		id
		title
		target_url
	}
`;

type Extras = {id: string; heart_count?: number | null; source_saved_at?: string | null; extracted_text?: string | null};

/**
 * Save detail: what the save is, why you kept it, the summary and the text, with Ask about this
 * and Open original at the bottom. Opened with lib/navigation/openSave.ts; id is the save's
 * repository link id (LinkType.id).
 */
/**
 * Inside the link viewer's expanded dock (components/linkViewer) the same screen is drawn over the
 * open page: Back closes the viewer and Open original collapses the dock to show the page.
 */
export type EmbeddedDetail = {id: string; onBack: () => void; onShowPage: () => void};

export default function SaveDetailScreen({embedded}: {embedded?: EmbeddedDetail} = {}) {
	const {id: rawId} = useLocalSearchParams<{id: string}>();
	const id = String(embedded?.id ?? rawId ?? '');
	const router = useRouter();
	const {c, isDark, radius, type} = useStacksTheme();
	// The reader's Markdown (page text, document text): reading size, the theme's colours, links in the in-app browser.
	const readerStyles = useMemo(() => ({
		body: {color: c.ink2, fontSize: type.reading.fontSize, lineHeight: type.reading.lineHeight},
		paragraph: {marginTop: 0, marginBottom: 12},
		strong: {color: c.ink, fontWeight: '600' as const},
		link: {color: c.brandFg},
		heading1: {color: c.ink, fontSize: 22, lineHeight: 28, marginTop: 8, marginBottom: 8},
		heading2: {color: c.ink, fontSize: 19, lineHeight: 25, marginTop: 8, marginBottom: 6},
		heading3: {color: c.ink, fontSize: 17, lineHeight: 23, marginTop: 6, marginBottom: 4},
		bullet_list: {marginBottom: 8},
		ordered_list: {marginBottom: 8},
		blockquote: {backgroundColor: c.line2, borderColor: c.line, paddingHorizontal: 10},
		code_inline: {backgroundColor: c.line2, color: c.ink},
		fence: {backgroundColor: c.line2, color: c.ink, borderColor: c.line},
		table: {borderColor: c.line},
		image: {borderRadius: 10, marginVertical: 6},
	}), [c, type]);
	const readerRules = useMemo(() => ({
		link: (node: any, children: React.ReactNode) => {
			const href: string = node.attributes?.href ?? '';
			return (
				<Text
					key={node.key}
					style={{color: c.brandFg}}
					onPress={() => {
						// Web addresses open in the link card; mailto:, tel: and app links go to the system.
						openLink({url: href});
					}}
				>
					{children}
				</Text>
			);
		},
	}), [c]);
	const {bottom} = useSafeAreaInsets();

	const {data, loading, error, refetch} = useQuery<{link: SaveDetail}>(QUERY_SAVE_DETAIL, {
		variables: {id},
		skip: !id,
		fetchPolicy: 'cache-and-network',
	});
	// Newer fields: if the backend lacks them this query fails on its own and the screen goes on without.
	const extras = useQuery<{link: Extras}>(QUERY_SAVE_DETAIL_EXTRAS, {
		variables: {id},
		skip: !id,
		fetchPolicy: 'cache-and-network',
		errorPolicy: 'ignore',
	});
	const me = useQuery<{user: {id: string}}>(QUERY_ME_ID, {fetchPolicy: 'cache-first'});
	const save: SaveDetail | undefined = data?.link ? {...data.link, ...(extras.data?.link ?? {})} : undefined;
	const hasHearts = typeof extras.data?.link?.heart_count === 'number';
	const hearts = useHearts(id, save?.heart_count);

	// "Hide from Recall" (decisions/0019): only when the backend has recall_exclusions.
	const exclusions = useQuery<{recall_exclusions?: {kind: string; value: string}[]}>(QUERY_RECALL_EXCLUSIONS, {
		fetchPolicy: 'cache-and-network',
		errorPolicy: 'ignore',
	});
	const exclusionList = supportedExclusions(exclusions.data);
	const site = save ? recallDomain(save) : null;
	const siteExcluded = !!site && isExcluded(exclusionList, 'domain', site);

	const [moreOpen, setMoreOpen] = useState(false);
	const [pickerOpen, setPickerOpen] = useState(false);
	const [tagsOpen, setTagsOpen] = useState(false);

	const apollo = useApolloClient();
	const [deleteLink] = useMutation(MUTATION_DELETE_LINK);

	const kind = save ? detailKind(save) : 'link';
	const title = save ? displayTitle(save) : '';
	const chips = useMemo(() => buildChips(save?.collections, save?.tags), [save]);
	const why = save ? whyNote(save) : null;
	const short = save ? inShort(save) : null;
	const body = save ? bodyText(save) : null;
	const link = save ? shareUrl(save) : null;
	// heart_link: owner or workspace writer (can_edit). update_link and delete_link: owner only.
	const canEdit = save?.can_edit !== false;
	const meId = me.data?.user?.id;
	const isOwner = meId && save?.user?.id ? String(save.user.id) === String(meId) : canEdit;

	const goBack = () => (embedded ? embedded.onBack() : router.canGoBack() ? router.back() : router.replace('/dashboard' as any));

	const afterSheet = (fn: () => void) => {
		setMoreOpen(false);
		setTimeout(fn, SHEET_GAP_MS);
	};

	const openReminder = () => setIsReminderModalVisible(true, id);

	const toggleSiteInRecall = async () => {
		if (!site) return;
		const excluded = !siteExcluded;
		try {
			const res = await apollo.mutate<{set_recall_exclusion?: {ok?: boolean} | null}>({
				mutation: MUTATION_SET_RECALL_EXCLUSION,
				variables: {kind: 'domain', value: site, excluded},
			});
			if (res.data?.set_recall_exclusion?.ok === false) throw new Error('not ok');
			await exclusions.refetch().catch(() => {});
			Toast.success(excluded ? `Recall won't show ${site}` : `Recall can show ${site} again`, 'bottom');
		} catch {
			Toast.error("Couldn't change Recall", 'bottom');
		}
	};

	const share = async () => {
		if (!save) return;
		const t = displayTitle(save);
		try {
			if (link) await Share.share(Platform.OS === 'ios' ? {url: link, message: t} : {message: `${t}\n${link}`, title: t});
			else await Share.share({message: [t, bodyText(save) ?? ''].filter(Boolean).join('\n\n')});
		} catch {
			// dismissed
		}
	};

	const copyLink = async () => {
		if (!link) return;
		try {
			await Clipboard.setStringAsync(link);
			Toast.success('Link copied', 'bottom');
		} catch {
			Toast.error("Couldn't copy the link", 'bottom');
		}
	};

	const confirmDelete = () => {
		Alert.alert('Delete this save?', 'It will be removed from Stacks everywhere. This cannot be undone.', [
			{text: 'Cancel', style: 'cancel'},
			{
				text: 'Delete',
				style: 'destructive',
				onPress: async () => {
					try {
						await deleteLink({variables: {link_id: id}});
						const ref = apollo.cache.identify({__typename: 'Link', id});
						if (ref) apollo.cache.evict({id: ref});
						apollo.cache.gc();
						Toast.success('Save deleted', 'bottom');
						goBack();
					} catch {
						Toast.error("Couldn't delete this save", 'bottom');
					}
				},
			},
		]);
	};

	const openOriginal = () => {
		if (!save) return;
		if (kind === 'page' && save.user_page?.id) {
			router.push(`/page/${save.user_page.id}` as any);
			return;
		}
		if (kind === 'quick_note' && save.quick_note?.id) {
			router.push({pathname: '/quick-note-editor', params: {id: save.quick_note.id}} as any);
			return;
		}
		const url = originalUrl(save);
		if (!url) return;
		// Android's WebView can't show PDFs or office files; the system opens those.
		const systemOpens = !isWebUrl(url) || kind === 'voice_note' || (kind === 'file' && Platform.OS === 'android' && save.uploaded_file?.category !== 'image');
		if (systemOpens) {
			Linking.openURL(url).catch(() => Toast.error("Couldn't open this save", 'bottom'));
			return;
		}
		// Uploaded files (PDFs, images on iOS) keep the full-screen viewer; web pages open in the link card.
		if (kind === 'file') {
			router.push({pathname: '/web-view', params: {url: encodeURIComponent(url), title: encodeURIComponent(title)}} as any);
			return;
		}
		if (embedded) {
			embedded.onShowPage();
			return;
		}
		openLink({url, title, saveId: id, save: {id, title, image_url: save.image_url, heart_count: save.heart_count}});
	};

	// The detail failed (offline, older backend): the row that was tapped still knows the address.
	const fallback = !save && error ? readFallback() : null;
	const fallbackUrl = fallback?.target_url || null;
	function readFallback(): {title?: string | null; target_url?: string | null} | null {
		try {
			const ref = apollo.cache.identify({__typename: 'Link', id});
			return ref ? apollo.cache.readFragment({id: ref, fragment: SAVE_FALLBACK}) : null;
		} catch {
			return null;
		}
	}
	const openFallback = () => {
		if (!fallbackUrl) return;
		openLink({url: fallbackUrl, title: displayTitle(fallback ?? {}), saveId: id});
	};

	// Word, PowerPoint, Excel and CSV uploads open in the in-app document viewer (app/file/[id].tsx);
	// Open original stays in More.
	const isOfficeDoc = !!save && isOfficeUpload(save);
	const openDocument = () => router.push(fileRoute(id, save?.uploaded_file?.filename || title) as any);

	const openLabel = kind === 'page' || kind === 'quick_note' ? 'Edit' : embedded ? 'Show page' : 'Open original';
	const canOpen = !!save && (kind === 'page' ? !!save.user_page?.id : kind === 'quick_note' ? !!save.quick_note?.id : !!originalUrl(save));
	const showImage = !!save?.image_url && (kind === 'file' ? save.uploaded_file?.category === 'image' : !body && !short);

	return (
		<SafeAreaView style={[styles.screen, {backgroundColor: c.paper}]} edges={embedded ? [] : ['top']}>
			<StatusBar style={isDark ? 'light' : 'dark'} />

			<View style={styles.topBar}>
				<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} style={styles.iconBtn} hitSlop={4}>
					<ChevronLeft size={24} color={c.ink} strokeWidth={1.9} />
				</Pressable>
				<View style={styles.topActions}>
					{save && canEdit && hasHearts && <HeartButton count={hearts.count} onTap={hearts.tap} />}
					<Pressable accessibilityRole="button" accessibilityLabel="Set a reminder" onPress={openReminder} disabled={!save} style={styles.iconBtn}>
						<Bell size={21} color={c.ink} strokeWidth={1.8} />
					</Pressable>
					<Pressable accessibilityRole="button" accessibilityLabel="Share" onPress={share} disabled={!save} style={styles.iconBtn}>
						<ShareIcon size={21} color={c.ink} strokeWidth={1.8} />
					</Pressable>
					<Pressable accessibilityRole="button" accessibilityLabel="More" onPress={() => setMoreOpen(true)} disabled={!save} style={styles.iconBtn}>
						<Ellipsis size={22} color={c.ink} strokeWidth={1.8} />
					</Pressable>
				</View>
			</View>

			{!save ? (
				<View style={styles.center}>
					{loading ? (
						<ActivityIndicator color={c.muted} />
					) : (
						<>
							<Text style={[type.body, {color: c.muted, textAlign: 'center'}]}>
								{error ? "This save couldn't be loaded. It may have been deleted." : 'Nothing to show.'}
							</Text>
							{error && (
								<View style={styles.fallbackRow}>
									<Pressable accessibilityRole="button" onPress={() => refetch()} style={[styles.retry, {borderColor: c.line}]}>
										<Text style={{color: c.ink, fontSize: 14}}>Try again</Text>
									</Pressable>
									{fallbackUrl && (
										<Pressable accessibilityRole="button" onPress={openFallback} style={[styles.retry, {borderColor: c.brand, backgroundColor: c.brand}]}>
											<Text style={{color: c.onBrand, fontSize: 14}}>Open original</Text>
										</Pressable>
									)}
								</View>
							)}
						</>
					)}
				</View>
			) : (
				<>
					<ScrollView contentContainerStyle={styles.article}>
						<Text style={[type.caption, {color: c.muted}]}>{metaLine(save)}</Text>
						<Text accessibilityRole="header" selectable style={[type.detailTitle, {color: c.ink}]}>
							{title}
						</Text>

						{chips.length > 0 && (
							<View style={styles.chips}>
								{chips.map(ch => (
									<View
										key={ch.key}
										style={[
											styles.chip,
											{borderRadius: radius.pill, backgroundColor: ch.kind === 'collection' ? c.collectionBg : c.tagBg},
										]}
									>
										<Text style={{fontSize: 12.5, color: ch.kind === 'collection' ? c.collectionFg : c.tagFg}}>{ch.label}</Text>
									</View>
								))}
							</View>
						)}

						{why && (
							<View style={[styles.note, {backgroundColor: c.noteBg}]}>
								<Text style={[styles.label, {color: c.noteLabel}]}>Why you saved it</Text>
								<Text selectable style={{fontSize: 14, lineHeight: 20, color: c.ink}}>{why}</Text>
							</View>
						)}

						{short && (
							<View style={{gap: 6}}>
								<Text style={[styles.label, {color: c.muted}]}>In short</Text>
								<Text selectable style={[type.reading, {color: c.ink}]}>{short}</Text>
							</View>
						)}

						{showImage && (
							<Image
								source={{uri: save.image_url!}}
								style={[styles.image, {backgroundColor: c.mist, borderRadius: radius.md}]}
								resizeMode={kind === 'file' ? 'contain' : 'cover'}
								accessibilityIgnoresInvertColors
							/>
						)}

						{body && (save && bodyIsMarkdown(save) ? (
							<Markdown style={readerStyles} rules={readerRules} mergeStyle>
								{readerMarkdown(body, save.target_url)}
							</Markdown>
						) : (
							<Text selectable style={[type.reading, {color: kind === 'quick_note' || kind === 'page' ? c.ink : c.ink2}]}>
								{body}
							</Text>
						))}
						{!body && (kind === 'page' || kind === 'quick_note') && (
							<Text style={[type.reading, {color: c.muted}]}>Nothing written yet. Tap Edit to start.</Text>
						)}
					</ScrollView>

					<View style={[styles.bottomBar, {backgroundColor: c.surface, borderTopColor: c.line, paddingBottom: Math.max(bottom, 12)}]}>
						<Pressable
							accessibilityRole="button"
							onPress={() => router.push(askAboutRoute(id) as any)}
							style={({pressed}) => [styles.pill, {borderColor: c.line, borderWidth: 1, opacity: pressed ? 0.7 : 1}]}
						>
							<Text style={{fontSize: 14.5, color: c.ink}}>Ask about this</Text>
						</Pressable>
						{isOfficeDoc ? (
							<Pressable
								accessibilityRole="button"
								onPress={openDocument}
								style={({pressed}) => [styles.pill, {backgroundColor: c.brand, opacity: pressed ? 0.85 : 1}]}
							>
								<Text style={{fontSize: 14.5, fontWeight: '500', color: c.onBrand}}>Open document</Text>
							</Pressable>
						) : canOpen && (
							<Pressable
								accessibilityRole="button"
								onPress={openOriginal}
								style={({pressed}) => [styles.pill, {backgroundColor: c.brand, opacity: pressed ? 0.85 : 1}]}
							>
								<Text style={{fontSize: 14.5, fontWeight: '500', color: c.onBrand}}>{openLabel}</Text>
							</Pressable>
						)}
					</View>

					<Sheet visible={moreOpen} onClose={() => setMoreOpen(false)}>
						{canEdit && hasHearts && (
							<SheetRow
								icon={<Heart size={20} color={c.brandFg} strokeWidth={1.8} />}
								label={`Heart${hearts.count > 0 ? ` (${hearts.count}${heartFlames(hearts.count) ? ` ${heartFlames(hearts.count)}` : ''})` : ''}`}
								onPress={hearts.tap}
							/>
						)}
						<SheetRow icon={<Bell size={20} color={c.ink} strokeWidth={1.8} />} label="Set a reminder" onPress={() => afterSheet(openReminder)} />
						<SheetRow icon={<FolderPlus size={20} color={c.ink} strokeWidth={1.8} />} label="Add to collection" onPress={() => afterSheet(() => setPickerOpen(true))} />
						{isOwner && (
							<SheetRow icon={<Tag size={20} color={c.ink} strokeWidth={1.8} />} label="Edit tags" onPress={() => afterSheet(() => setTagsOpen(true))} />
						)}
						{exclusionList && site && (
							<SheetRow
								icon={siteExcluded ? <Eye size={20} color={c.ink} strokeWidth={1.8} /> : <EyeOff size={20} color={c.ink} strokeWidth={1.8} />}
								label={domainExclusionLabel(siteExcluded)}
								onPress={() => afterSheet(toggleSiteInRecall)}
							/>
						)}
						{isOfficeDoc && (
							<SheetRow icon={<FileText size={20} color={c.ink} strokeWidth={1.8} />} label="Open document" onPress={() => afterSheet(openDocument)} />
						)}
						{isOfficeDoc && canOpen && (
							<SheetRow icon={<ExternalLink size={20} color={c.ink} strokeWidth={1.8} />} label="Open original" onPress={() => afterSheet(openOriginal)} />
						)}
						<SheetRow icon={<ShareIcon size={20} color={c.ink} strokeWidth={1.8} />} label="Share" onPress={() => afterSheet(share)} />
						{link && <SheetRow icon={<Copy size={20} color={c.ink} strokeWidth={1.8} />} label="Copy link" onPress={() => afterSheet(copyLink)} />}
						{isOwner && (
							<SheetRow icon={<Trash2 size={20} color={c.danger} strokeWidth={1.8} />} label="Delete" danger onPress={() => afterSheet(confirmDelete)} />
						)}
					</Sheet>

					<CollectionPicker
						visible={pickerOpen}
						onClose={() => setPickerOpen(false)}
						linkId={id}
						selectedIds={(save.collections ?? []).map(col => String(col.id))}
						onChanged={() => refetch()}
					/>
					{tagsOpen && <TagEditor visible onClose={() => setTagsOpen(false)} linkId={id} tags={save.tags ?? []} />}
				</>
			)}
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	screen: {flex: 1},
	topBar: {paddingHorizontal: 8, paddingTop: 4, paddingBottom: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
	topActions: {flexDirection: 'row', alignItems: 'center', gap: 2},
	iconBtn: {width: 44, height: 44, alignItems: 'center', justifyContent: 'center'},
	center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14},
	fallbackRow: {flexDirection: 'row', gap: 10},
	retry: {borderWidth: 1, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 9},
	article: {paddingHorizontal: 22, paddingTop: 4, paddingBottom: 28, gap: 14},
	chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
	chip: {height: 26, paddingHorizontal: 10, justifyContent: 'center'},
	note: {paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, gap: 4},
	label: {fontSize: 12, letterSpacing: 0.96, textTransform: 'uppercase'},
	image: {width: '100%', aspectRatio: 16 / 10},
	bottomBar: {paddingTop: 12, paddingHorizontal: 20, borderTopWidth: 1, flexDirection: 'row', gap: 10},
	pill: {flex: 1, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center'},
});
