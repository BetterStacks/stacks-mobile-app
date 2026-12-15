jest.mock("@react-native-firebase/messaging", () => ({AuthorizationStatus: {AUTHORIZED: 1, PROVISIONAL: 2}}));
jest.mock("@/lib/apollo/client", () => ({}));
jest.mock("expo-router", () => ({router: {push: jest.fn()}}));
jest.mock("@react-native-async-storage/async-storage", () =>
	require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

import AsyncStorage from "@react-native-async-storage/async-storage";
import {countAppOpen, markPushOfferSeen, PROMPT_AFTER_OPENS, routeForNotification, shouldOfferPush} from "@/lib/push";

describe("reminder taps", () => {
	it("opens the saved page in the in-app browser", () => {
		expect(routeForNotification({url: "https://stripe.com/pricing", title: "Stripe Pricing"})).toEqual({
			pathname: "/web-view",
			params: {url: encodeURIComponent("https://stripe.com/pricing"), title: encodeURIComponent("Stripe Pricing")},
		});
	});

	it("goes Home without a usable url", () => {
		expect(routeForNotification(undefined)).toEqual({pathname: "/dashboard"});
		expect(routeForNotification({url: "javascript:alert(1)"})).toEqual({pathname: "/dashboard"});
	});
});

describe("reminder offer on Home", () => {
	beforeEach(() => AsyncStorage.clear());

	it("waits for a few opens, then shows once", async () => {
		expect(await shouldOfferPush()).toBe(false);
		for (let i = 0; i < PROMPT_AFTER_OPENS; i++) await countAppOpen();
		expect(await shouldOfferPush()).toBe(true);
		await markPushOfferSeen();
		expect(await shouldOfferPush()).toBe(false);
	});
});
