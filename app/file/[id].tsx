import React from 'react';
import {ActivityIndicator, Linking, Platform, Pressable, Share, StyleSheet, Text, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {useLocalSearchParams, useRouter} from 'expo-router';
import {useQuery} from '@apollo/client';
import WebView, {type WebViewNavigation} from 'react-native-webview';
import {ChevronLeft, ExternalLink, Share as ShareIcon} from 'lucide-react-native';
import {Toast} from 'toastify-react-native';

import {useStacksTheme} from '@/constants/stacksTheme';
import {getValueFromStorage} from '@/utils/storage/getStorage';
import {QUERY_SAVE_DETAIL} from '@/lib/api/graphql/queries';
import {originalUrl, isWebUrl, type SaveDetail} from '@/lib/saveDetail';
import {displayTitle} from '@/lib/saves';
import {fileViewerUrl} from '@/lib/officeDocs';
import {PAGE_EDITOR_ORIGIN} from '@/lib/pageEditor';

/**
 * An uploaded office document (Word, PowerPoint, Excel, CSV) in the dashboard's phone viewer
 * (/file, a WebView), under the app's paper header: back, the file name, Open original and Share.
 * Auth and theme go in the address, as on the page editor (lib/pageEditor.ts). id is the save's
 * repository link id. The token is never logged or shown.
 */
export default function FileViewerScreen() {
	const {id: rawId, title: rawTitle} = useLocalSearchParams<{id: string; title?: string}>();
	const id = String(rawId ?? '');
	const router = useRouter();
	const {c, isDark, type} = useStacksTheme();
	const [token, setToken] = React.useState<string | null | undefined>(undefined);
	const [loading, setLoading] = React.useState(true);
	const [failed, setFailed] = React.useState(false);
	const [attempt, setAttempt] = React.useState(0);

	React.useEffect(() => {
		getValueFromStorage('token').then(t => setToken(t || null)).catch(() => setToken(null));
	}, []);

	// The detail screen usually put this in the cache already; it gives the file name and address.
	const {data} = useQuery<{link: SaveDetail}>(QUERY_SAVE_DETAIL, {
		variables: {id},
		skip: !id,
		fetchPolicy: 'cache-first',
		errorPolicy: 'ignore',
	});
	const save = data?.link;
	const fileName = save?.uploaded_file?.filename?.trim() || (save ? displayTitle(save) : '') || (rawTitle ? String(rawTitle) : '') || 'Document';
	const fileUrl = save ? originalUrl(save) : null;

	const goBack = () => (router.canGoBack() ? router.back() : router.replace('/dashboard' as any));

	const openOriginal = () => {
		if (!fileUrl) return;
		Linking.openURL(fileUrl).catch(() => Toast.error("Couldn't open the file", 'bottom'));
	};

	const share = async () => {
		if (!fileUrl || !isWebUrl(fileUrl)) return;
		try {
			await Share.share(Platform.OS === 'ios' ? {url: fileUrl, message: fileName} : {message: `${fileName}\n${fileUrl}`, title: fileName});
		} catch {
			// dismissed
		}
	};

	const retry = () => {
		setFailed(false);
		setLoading(true);
		setAttempt(a => a + 1);
	};

	// The viewer stays in the WebView; anything it links out to (Download original) opens in the system.
	const onShouldStart = (req: WebViewNavigation & {isTopFrame?: boolean}) => {
		if (req.isTopFrame === false) return true;
		const url = req.url ?? '';
		if (!/^https?:/i.test(url) || url.startsWith(PAGE_EDITOR_ORIGIN)) return true;
		Linking.openURL(url).catch(() => {});
		return false;
	};

	const showError = failed || token === null;

	return (
		<SafeAreaView style={[styles.screen, {backgroundColor: c.paper}]} edges={['top', 'left', 'right']}>
			<StatusBar style={isDark ? 'light' : 'dark'} />

			<View style={styles.header}>
				<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} style={styles.iconBtn} hitSlop={4}>
					<ChevronLeft size={24} color={c.ink} strokeWidth={1.9} />
				</Pressable>
				<Text numberOfLines={1} accessibilityRole="header" style={[styles.title, {color: c.ink}]}>
					{fileName}
				</Text>
				<View style={styles.actions}>
					<Pressable accessibilityRole="button" accessibilityLabel="Open original" onPress={openOriginal} disabled={!fileUrl} style={[styles.iconBtn, !fileUrl && styles.dim]}>
						<ExternalLink size={20} color={c.ink} strokeWidth={1.8} />
					</Pressable>
					<Pressable accessibilityRole="button" accessibilityLabel="Share" onPress={share} disabled={!fileUrl} style={[styles.iconBtn, !fileUrl && styles.dim]}>
						<ShareIcon size={20} color={c.ink} strokeWidth={1.8} />
					</Pressable>
				</View>
			</View>

			<View style={[styles.body, {backgroundColor: c.paper}]}>
				{showError ? (
					<View style={styles.center}>
						<Text style={[type.body, {color: c.muted, textAlign: 'center'}]}>
							{token === null ? 'Sign in again to view this document.' : "This document couldn't be shown here."}
						</Text>
						<View style={styles.row}>
							{token !== null && (
								<Pressable accessibilityRole="button" onPress={retry} style={[styles.btn, {borderColor: c.line}]}>
									<Text style={{color: c.ink, fontSize: 14}}>Try again</Text>
								</Pressable>
							)}
							{fileUrl && (
								<Pressable accessibilityRole="button" onPress={openOriginal} style={[styles.btn, {borderColor: c.brand, backgroundColor: c.brand}]}>
									<Text style={{color: c.onBrand, fontSize: 14}}>Open original</Text>
								</Pressable>
							)}
						</View>
					</View>
				) : (
					<>
						{token && id ? (
							<WebView
								key={attempt}
								source={{uri: fileViewerUrl(id, token, isDark)}}
								style={{backgroundColor: c.paper}}
								onLoadStart={() => setLoading(true)}
								onLoadEnd={() => setLoading(false)}
								onError={() => setFailed(true)}
								onHttpError={e => {
									if (e.nativeEvent.statusCode >= 400) setFailed(true);
								}}
								onShouldStartLoadWithRequest={onShouldStart}
								setSupportMultipleWindows={false}
								allowsBackForwardNavigationGestures={false}
								automaticallyAdjustContentInsets={false}
								overScrollMode="never"
							/>
						) : null}
						{loading && (
							<View style={[StyleSheet.absoluteFill, styles.center, {backgroundColor: c.paper}]} pointerEvents="none">
								<ActivityIndicator color={c.muted} />
							</View>
						)}
					</>
				)}
			</View>
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	screen: {flex: 1},
	header: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingTop: 4, paddingBottom: 4, gap: 4},
	title: {flex: 1, fontSize: 16, fontWeight: '600'},
	actions: {flexDirection: 'row', alignItems: 'center'},
	iconBtn: {width: 44, height: 44, alignItems: 'center', justifyContent: 'center'},
	dim: {opacity: 0.4},
	body: {flex: 1, width: '100%'},
	center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14},
	row: {flexDirection: 'row', gap: 10},
	btn: {borderWidth: 1, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 9},
});
