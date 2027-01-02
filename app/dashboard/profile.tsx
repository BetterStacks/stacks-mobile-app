import React, {useEffect, useState} from 'react';
import {ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View} from 'react-native';
import {gql, useQuery} from '@apollo/client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useRouter} from 'expo-router';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Bell, LogOut, LucideIcon, Mail, Moon, Phone, Trash2} from 'lucide-react-native';
import {Toast} from 'toastify-react-native';
import {QUERY_USER} from '@/lib/api/graphql/queries';
import DeleteAccountModal from '@/components/DeleteAccountModal';
import {PlanCard} from '@/components/plan/PlanCard';
import {PublicPageCard} from '@/components/profile/PublicPageCard';
import {usePlanStatus} from '@/hooks/usePlanStatus';
import {disablePush, enablePush, isPushOptedIn} from '@/lib/push';
import {useStacksTheme} from '@/constants/stacksTheme';
import {useTheme} from '@/contexts/ThemeContext';
import {ACCOUNT_SETTINGS_URL, publicCount, publicProfileUrl} from '@/lib/profile';

/** Only what the public page line needs, apart from QUERY_USER so a slow list never holds up the screen. */
const QUERY_PUBLIC_COLLECTIONS = gql`
	query YouPublicCollections {
		collections {
			id
			public_visible
			owner
		}
	}
`;

/** The bio takes this many lines until it is opened. */
const BIO_LINES = 2;

/** The You tab: who you are, your public page, your plan, then settings. */
export default function ProfileScreen() {
	const router = useRouter();
	const {c, isDark, radius, type} = useStacksTheme();
	const {toggleTheme} = useTheme();
	const {data, loading, error, refetch} = useQuery(QUERY_USER);
	const {data: lists} = useQuery(QUERY_PUBLIC_COLLECTIONS, {fetchPolicy: 'cache-and-network'});
	const plan = usePlanStatus();
	const [deleting, setDeleting] = useState(false);
	const [dailyReminder, setDailyReminder] = useState(false);
	const [bioOpen, setBioOpen] = useState(false);
	const [bioLong, setBioLong] = useState(false);

	useEffect(() => {
		isPushOptedIn().then(setDailyReminder);
	}, []);

	const changeReminder = async (on: boolean) => {
		setDailyReminder(on);
		try {
			if (!on) {
				await disablePush();
				Toast.success('Daily reminder is off');
				return;
			}
			const ok = await enablePush();
			setDailyReminder(ok);
			Toast.success(ok ? 'Daily reminder is on' : 'Notifications are off for Stacks in Settings');
		} catch {
			setDailyReminder(!on);
			Toast.error("Couldn't change the daily reminder");
		}
	};

	const changeTheme = async () => {
		try {
			await toggleTheme();
		} catch (e) {
			console.error('Failed to save theme preference:', e);
			Toast.error("Couldn't change the theme");
		}
	};

	const logout = async () => {
		try {
			await AsyncStorage.multiRemove(['gqlToken', 'userToken', 'refreshToken', 'userId', 'userEmail']);
			// The main token, used to tell whether anyone is signed in
			await AsyncStorage.removeItem('token');
			Toast.success('Logged out');
			// The app's root checks the token and goes to sign in
			router.replace('/');
		} catch (e) {
			Alert.alert("Couldn't log out", 'Please try again.');
			console.error('Logout error:', e);
		}
	};

	if (loading && !data) {
		return (
			<View style={[styles.centre, {backgroundColor: c.paper}]}>
				<ActivityIndicator size="large" color={c.brandFg} />
			</View>
		);
	}

	const user = data?.user;
	if (error && !user) {
		return (
			<View style={[styles.centre, {backgroundColor: c.paper, gap: 16}]}>
				<Text style={[type.body, {color: c.ink}]}>Your account didn’t load.</Text>
				<Pressable accessibilityRole="button" onPress={() => refetch()} style={[styles.retry, {backgroundColor: c.brand}]}>
					<Text style={{color: c.onBrand, fontSize: 15, fontWeight: '500'}}>Try again</Text>
				</Pressable>
			</View>
		);
	}

	const name = user?.name?.trim() || 'You';
	const bio = (user?.description ?? '').trim();
	const pageUrl = publicProfileUrl(user?.slug);
	const track = {false: c.line, true: c.brand};
	const card = [styles.group, {backgroundColor: c.surface, borderColor: c.line, borderRadius: radius.lg}];

	return (
		<SafeAreaView style={{flex: 1, backgroundColor: c.paper}} edges={['top']}>
			<ScrollView contentContainerStyle={styles.content}>
				<View style={styles.head}>
					{user?.profile_image_url ? (
						<Image source={{uri: user.profile_image_url}} style={[styles.avatar, {backgroundColor: c.mist}]} accessibilityIgnoresInvertColors />
					) : (
						<View style={[styles.avatar, styles.initial, {backgroundColor: c.mist}]}>
							<Text style={[type.sectionTitle, {color: c.brandFg}]}>{name.charAt(0).toUpperCase()}</Text>
						</View>
					)}
					<View style={{flex: 1}}>
						<Text accessibilityRole="header" numberOfLines={2} style={[type.screenTitle, {color: c.ink}]}>{name}</Text>
						{!!user?.username && <Text numberOfLines={1} style={[type.body, {color: c.muted}]}>@{user.username}</Text>}
					</View>
				</View>

				{!!user?.job_title && <Text style={[type.itemTitle, {color: c.ink}]}>{user.job_title}</Text>}
				{!!bio && (
					<View style={{gap: 2}}>
						{/* Measured once at full length, out of sight, to know whether "More" is needed */}
						{!bioLong && !bioOpen && (
							<Text
								style={[type.body, styles.measure]}
								onTextLayout={e => setBioLong(e.nativeEvent.lines.length > BIO_LINES)}
								accessibilityElementsHidden
								importantForAccessibility="no-hide-descendants"
							>
								{bio}
							</Text>
						)}
						<Text numberOfLines={bioOpen ? undefined : BIO_LINES} style={[type.body, {color: c.ink2}]}>{bio}</Text>
						{bioLong && (
							<Pressable accessibilityRole="button" onPress={() => setBioOpen(o => !o)} hitSlop={10} style={{alignSelf: 'flex-start'}}>
								<Text style={[type.body, {color: c.brandFg, fontWeight: '500'}]}>{bioOpen ? 'Less' : 'More'}</Text>
							</Pressable>
						)}
					</View>
				)}

				{pageUrl && <PublicPageCard url={pageUrl} name={name} count={publicCount(lists?.collections)} />}

				<PlanCard status={plan.status} recap={plan.recap} canBuy={plan.canBuy} />

				<View style={card}>
					<Row icon={Mail} label={user?.email || 'No email'} first />
					{!!user?.phone && <Row icon={Phone} label={user.phone} />}
					<Row icon={Moon} label="Dark Mode">
						<Switch value={isDark} onValueChange={changeTheme} trackColor={track} ios_backgroundColor={c.line} accessibilityLabel="Dark Mode" />
					</Row>
					<Row icon={Bell} label="Daily reminder of a past save">
						<Switch value={dailyReminder} onValueChange={changeReminder} trackColor={track} ios_backgroundColor={c.line} accessibilityLabel="Daily reminder of a past save" />
					</Row>
				</View>

				<View style={card}>
					<Row icon={LogOut} label="Logout" onPress={logout} first />
					<Row icon={Trash2} label="Delete Account" onPress={() => setDeleting(true)} danger />
				</View>

				<Pressable accessibilityRole="link" onPress={() => Linking.openURL(ACCOUNT_SETTINGS_URL)} hitSlop={8} style={{alignSelf: 'center'}}>
					<Text style={[type.body, {color: c.muted}]}>Edit your name, photo and bio on the web</Text>
				</Pressable>
			</ScrollView>

			<DeleteAccountModal visible={deleting} onClose={() => setDeleting(false)} />
		</SafeAreaView>
	);
}

/** One line of a settings card: an icon, a label, and a switch or a tap. */
function Row({icon: Icon, label, children, onPress, first, danger}: {
	icon: LucideIcon; label: string; children?: React.ReactNode; onPress?: () => void; first?: boolean; danger?: boolean;
}) {
	const {c} = useStacksTheme();
	const colour = danger ? c.danger : c.ink;
	const row = [styles.row, !first && {borderTopWidth: 1, borderTopColor: c.line2}];
	const inner = (
		<>
			<Icon size={19} color={danger ? c.danger : c.muted} strokeWidth={1.8} />
			<Text numberOfLines={2} style={{flex: 1, fontSize: 15, color: colour}}>{label}</Text>
			{children}
		</>
	);
	if (!onPress) return <View style={row}>{inner}</View>;
	return (
		<Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({pressed}) => [row, {opacity: pressed ? 0.6 : 1}]}>
			{inner}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	centre: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20},
	retry: {minHeight: 46, borderRadius: 23, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center'},
	content: {padding: 16, paddingTop: 20, paddingBottom: 32, gap: 18},
	head: {flexDirection: 'row', alignItems: 'center', gap: 16},
	avatar: {width: 72, height: 72, borderRadius: 36},
	initial: {alignItems: 'center', justifyContent: 'center'},
	measure: {position: 'absolute', left: 0, right: 0, opacity: 0},
	group: {borderWidth: 1, paddingHorizontal: 16},
	row: {minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8},
});
