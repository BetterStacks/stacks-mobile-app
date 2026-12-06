import {Tabs} from "expo-router";
import React from "react";
import {useColorScheme} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import {HapticTab} from "@/components/HapticTab";
import {IconSymbol} from "@/components/ui/IconSymbol";
import TabBarBackground from "@/components/ui/TabBarBackground";
import {Colors as colors} from "@/components/design/colors";

export default function DashboardLayout() {
	const colorScheme = useColorScheme() ?? undefined;
	const isDark = colorScheme === 'dark';
	// Android 15+ draws the app behind the system navigation bar, so the tab bar must grow by the
	// bottom inset. On iPhones the inset is 34, which keeps the old height of 85.
	const {bottom} = useSafeAreaInsets();

	return (
		<Tabs
			screenOptions={{
				tabBarActiveTintColor: colors.TextColor.LignMainColor,
				tabBarInactiveTintColor: isDark ? "#8F8F8F" : "#737373",
				headerShown: false,
				tabBarButton: HapticTab,
				tabBarBackground: () => <TabBarBackground colorScheme={colorScheme} />,
				tabBarLabelStyle: {
					fontSize: 14,
					color: isDark ? "#FFFFFF" : undefined,
				},
				tabBarStyle: {
					height: 51 + bottom,
					paddingTop: 15,
					borderTopColor: isDark ? "#262626" : undefined,
					borderTopWidth: isDark ? 0 : undefined,
				},
			}}
		>
			<Tabs.Screen
				name="index"
				options={{
					title: "Home",
					tabBarIcon: ({ color }) => (
						<IconSymbol name="house.fill" color={color} />
					),
				}}
			/>
			<Tabs.Screen
				name="ai"
				options={{
					title: "Stacks AI",
					tabBarIcon: ({ color }) => (
						<IconSymbol name="sparkles" color={color} />
					),
				}}
			/>
			<Tabs.Screen
				name="search"
				options={{
					title: "Search",
					tabBarIcon: ({ color }) => (
						<IconSymbol name="search.fill" color={color} />
					),
				}}
			/>
			<Tabs.Screen
				name="recall"
				options={{
					title: "Recall",
					tabBarIcon: ({ color }) => (
						<IconSymbol name="aperture.fill" color={color} />
					),
				}}
			/>
			<Tabs.Screen
				name="profile"
				options={{
					title: "Profile",
					tabBarIcon: ({ color }) => (
						<IconSymbol name="person.fill" color={color} />
					),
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
