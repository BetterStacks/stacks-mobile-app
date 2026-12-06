import {Tabs} from "expo-router";
import React from "react";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {House, Library, MessageSquare, Search, User} from "lucide-react-native";

import {HapticTab} from "@/components/HapticTab";
import {useStacksTheme} from "@/constants/stacksTheme";

/** Five tabs: Home, Search, Ask, Library, You. Older screens stay reachable from Library and Home. */
export default function DashboardLayout() {
	const {c} = useStacksTheme();
	// Android 15+ draws the app behind the system navigation bar, so the tab bar must grow by the
	// bottom inset. On iPhones the inset is 34, which gives a height of 85.
	const {bottom} = useSafeAreaInsets();

	return (
		<Tabs
			screenOptions={{
				tabBarActiveTintColor: c.brandFg,
				tabBarInactiveTintColor: c.muted,
				headerShown: false,
				tabBarButton: HapticTab,
				tabBarLabelStyle: {fontSize: 11},
				tabBarStyle: {
					height: 51 + bottom,
					paddingTop: 8,
					backgroundColor: c.surface,
					borderTopColor: c.line,
					borderTopWidth: 1,
				},
			}}
		>
			<Tabs.Screen
				name="index"
				options={{
					title: "Home",
					tabBarIcon: ({ color }) => <House size={22} color={color} strokeWidth={1.8} />,
				}}
			/>
			<Tabs.Screen
				name="search"
				options={{
					title: "Search",
					tabBarIcon: ({ color }) => <Search size={22} color={color} strokeWidth={1.8} />,
				}}
			/>
			<Tabs.Screen
				name="ai"
				options={{
					title: "Ask",
					tabBarIcon: ({ color }) => <MessageSquare size={22} color={color} strokeWidth={1.8} />,
				}}
			/>
			<Tabs.Screen
				name="library"
				options={{
					title: "Library",
					tabBarIcon: ({ color }) => <Library size={22} color={color} strokeWidth={1.8} />,
				}}
			/>
			<Tabs.Screen
				name="profile"
				options={{
					title: "You",
					tabBarIcon: ({ color }) => <User size={22} color={color} strokeWidth={1.8} />,
				}}
			/>
			{/* Recall moved off the tab bar: reachable from Home ("Worth another look" > More). */}
			<Tabs.Screen
				name="recall"
				options={{
					href: null
				}}
			/>
			<Tabs.Screen
				name="collection"
				options={{
					href: null
				}}
			/>
			<Tabs.Screen
				name="collections"
				options={{
					href: null
				}}
			/>
			<Tabs.Screen
				name="pages/[id]"
				options={{
					href: null
				}}
			/>
		</Tabs>
	);
}
