// Daily "Worth another look" reminders (decision 0012). Opt-in only: permission is asked when the
// person turns reminders on, never at launch. Tokens go to the existing
// subscribe_notification_token mutation with daily_reminder: true (backend DailyResurface). Turning
// reminders off sends daily_reminder: false and deletes the device's FCM token.
import {PermissionsAndroid, Platform} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
	AuthorizationStatus,
	deleteToken,
	getInitialNotification,
	getMessaging,
	getToken,
	onNotificationOpenedApp,
	requestPermission,
} from "@react-native-firebase/messaging";
import {router} from "expo-router";
import {openLink} from "@/lib/linkViewer";

import client from "@/lib/apollo/client";
import {MUTATION_SUBSCRIBE_NOTIFICATION} from "@/lib/api/graphql/mutations";

const OPT_IN_KEY = "push.dailyResurface";
const PROMPT_SEEN_KEY = "push.promptSeen";
const OPENS_KEY = "app.opens";

/** How many app opens before Home offers reminders. Never on the first launch. */
export const PROMPT_AFTER_OPENS = 3;

export async function isPushOptedIn(): Promise<boolean> {
	try {
		return (await AsyncStorage.getItem(OPT_IN_KEY)) === "1";
	} catch {
		return false;
	}
}

async function register(): Promise<boolean> {
	if (Platform.OS === "android" && Number(Platform.Version) >= 33) {
		const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
		if (res !== PermissionsAndroid.RESULTS.GRANTED) return false;
	}
	const status = await requestPermission(getMessaging());
	const allowed =
		status === AuthorizationStatus.AUTHORIZED || status === AuthorizationStatus.PROVISIONAL;
	if (!allowed) return false;

	const token = await getToken(getMessaging());
	await client.mutate({
		mutation: MUTATION_SUBSCRIBE_NOTIFICATION,
		variables: {token, device_type: Platform.OS === "android" ? "android" : "ios", daily_reminder: true},
	});
	return true;
}

/** Turns reminders on. Returns false when the person declined the system permission. */
export async function enablePush(): Promise<boolean> {
	const ok = await register();
	await AsyncStorage.setItem(OPT_IN_KEY, ok ? "1" : "0").catch(() => {});
	return ok;
}

export async function disablePush(): Promise<void> {
	await AsyncStorage.setItem(OPT_IN_KEY, "0").catch(() => {});
	try {
		const token = await getToken(getMessaging());
		await client.mutate({
			mutation: MUTATION_SUBSCRIBE_NOTIFICATION,
			variables: {token, device_type: Platform.OS === "android" ? "android" : "ios", daily_reminder: false},
		});
	} catch {
		// Offline: deleting the token below still stops delivery.
	}
	try {
		await deleteToken(getMessaging());
	} catch {
		// Nothing to delete.
	}
}

/** Re-sends the token on launch for people who opted in (tokens rotate). Errors are ignored. */
export async function refreshPushToken(): Promise<void> {
	if (!(await isPushOptedIn())) return;
	try {
		await register();
	} catch {
		// Offline or permission revoked in Settings; try again next launch.
	}
}

/** Counts launches; true once Home may offer reminders (after a few opens, once only). */
export async function shouldOfferPush(): Promise<boolean> {
	try {
		const [opens, seen, optedIn] = await Promise.all([
			AsyncStorage.getItem(OPENS_KEY),
			AsyncStorage.getItem(PROMPT_SEEN_KEY),
			isPushOptedIn(),
		]);
		return !optedIn && seen !== "1" && Number(opens ?? 0) >= PROMPT_AFTER_OPENS;
	} catch {
		return false;
	}
}

export async function markPushOfferSeen(): Promise<void> {
	await AsyncStorage.setItem(PROMPT_SEEN_KEY, "1").catch(() => {});
}

export async function countAppOpen(): Promise<void> {
	try {
		const n = Number((await AsyncStorage.getItem(OPENS_KEY)) ?? 0);
		await AsyncStorage.setItem(OPENS_KEY, String(n + 1));
	} catch {
		// Storage unavailable; the offer just won't show.
	}
}

export type NotificationRoute = {pathname: string; params?: Record<string, string>};

/** Where a tapped reminder goes: the saved page (payload `url`, optional `title`) in the in-app browser, otherwise Home. */
export function routeForNotification(data: Record<string, unknown> | undefined): NotificationRoute {
	const url = typeof data?.url === "string" && /^https?:\/\//.test(data.url) ? data.url : undefined;
	if (!url) return {pathname: "/dashboard"};
	const title = typeof data?.title === "string" ? data.title : "";
	return {pathname: "/web-view", params: {url: encodeURIComponent(url), title: encodeURIComponent(title)}};
}

/** Wires taps on reminders (app in background or closed). Returns an unsubscribe function. */
export function listenForNotificationTaps(): () => void {
	const open = (data: Record<string, unknown> | undefined) => {
		const route = routeForNotification(data);
		// The saved page opens in the link card over Home (queued until the card's host is up).
		if (route.pathname === "/web-view" && route.params?.url) {
			openLink({url: decodeURIComponent(route.params.url), title: decodeURIComponent(route.params.title ?? "")});
			return;
		}
		router.push(route as never);
	};
	const m = getMessaging();
	getInitialNotification(m)
		.then(msg => msg && open(msg.data))
		.catch(() => {});
	return onNotificationOpenedApp(m, msg => open(msg.data));
}
