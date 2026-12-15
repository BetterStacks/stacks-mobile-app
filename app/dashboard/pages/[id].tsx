import {StatusBar} from "expo-status-bar";
import {BackHandler, Pressable, StyleSheet, Text, View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import React from "react";
import WebView, {WebViewMessageEvent} from "react-native-webview";
import {ChevronLeft} from "lucide-react-native";
import {getValueFromStorage} from "@/utils/storage/getStorage";
import {useLocalSearchParams, useRouter} from "expo-router";
import {useStacksTheme} from "@/constants/stacksTheme";
import {FLUSH_PAGE_JS, FLUSH_TIMEOUT_MS, isFlushedMessage, pageEditorUrl} from "@/lib/pageEditor";

/**
 * A page (user_pages) in the dashboard's phone editor (/page, a WebView), under the app's paper
 * header: back on the left, Done on the right. Both save what is pending first: the screen asks the
 * page to flush (FLUSH_PAGE_JS) and closes when it answers, or after FLUSH_TIMEOUT_MS.
 * The WebView matches the app's colour scheme through `&theme=`.
 */
const IndividualPage = () => {
	const [token, setToken] = React.useState<string | null>(null);
	const {c, isDark} = useStacksTheme();
	const router = useRouter();
	const {id} = useLocalSearchParams();
	const webView = React.useRef<React.ComponentRef<typeof WebView>>(null);
	const closing = React.useRef<(() => void) | null>(null);

	React.useEffect(() => {
		const fetchToken = async () => {
			const storedToken = await getValueFromStorage("token");
			setToken(storedToken);
		};
		fetchToken();
	}, []);

	const leave = React.useCallback(() => {
		if (router.canGoBack()) router.back();
		else router.replace('/dashboard' as any);
	}, [router]);

	const close = React.useCallback(() => {
		if (closing.current) return;
		if (!webView.current) {
			leave();
			return;
		}
		let done = false;
		const finish = () => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			closing.current = null;
			leave();
		};
		const timer = setTimeout(finish, FLUSH_TIMEOUT_MS);
		closing.current = finish;
		webView.current.injectJavaScript(FLUSH_PAGE_JS);
	}, [leave]);

	const onMessage = React.useCallback((e: WebViewMessageEvent) => {
		if (isFlushedMessage(e.nativeEvent.data)) closing.current?.();
	}, []);

	// Android's back button saves first too
	React.useEffect(() => {
		const sub = BackHandler.addEventListener('hardwareBackPress', () => {
			close();
			return true;
		});
		return () => sub.remove();
	}, [close]);

	return (
		<SafeAreaView style={[styles.container, {backgroundColor: c.paper}]} edges={['top', 'left', 'right']}>
			<StatusBar style={isDark ? "light" : "dark"} />

			<View style={styles.header}>
				<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={close} style={styles.iconBtn} hitSlop={4}>
					<ChevronLeft size={24} color={c.ink} strokeWidth={1.9} />
				</Pressable>
				<Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={close} style={styles.doneBtn} hitSlop={6}>
					<Text style={[styles.doneText, {color: c.brandFg}]}>Done</Text>
				</Pressable>
			</View>

			<View style={[styles.webViewContainer, {backgroundColor: c.paper}]}>
				{token && <WebView
					ref={webView}
					source={{uri: pageEditorUrl(String(id), token, isDark)}}
					style={{backgroundColor: c.paper}}
					onMessage={onMessage}
					// the page has its own format bar above the keyboard
					hideKeyboardAccessoryView
					keyboardDisplayRequiresUserAction={false}
					automaticallyAdjustContentInsets={false}
					overScrollMode="never"
				/>}
			</View>
		</SafeAreaView>
	)
}

export default IndividualPage;

const styles = StyleSheet.create({
	container: {
		flex: 1,
	},
	header: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		paddingHorizontal: 8,
		paddingTop: 4,
		paddingBottom: 4,
	},
	iconBtn: {width: 44, height: 44, alignItems: 'center', justifyContent: 'center'},
	doneBtn: {height: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center'},
	doneText: {fontSize: 16, fontWeight: '600'},
	webViewContainer: {
		flex: 1,
		width: "100%",
	},
});
