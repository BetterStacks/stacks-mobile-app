/**
 * The mobile redesign's design tokens, taken from the web dashboard's v2 look
 * (dashboard repo: styles/v2.css, --v2-* and --v2-ed-* variables). One place for colours,
 * type, spacing and radii; screens read them through useStacksTheme().
 *
 * Type: Instrument Serif for screen and section headings (the dashboard's editorial voice),
 * the platform font for everything else.
 */
import {useColorScheme} from '@/hooks/useColorScheme';

export type StacksPalette = {
	paper: string; // screen background
	surface: string; // cards
	line: string; // card borders
	line2: string; // dividers inside cards
	ink: string; // body text
	ink2: string; // secondary text
	muted: string; // captions
	brand: string; // filled buttons
	brandFg: string; // teal text and active tab
	onBrand: string; // text on filled buttons
	mist: string; // image placeholders
	successBg: string;
	successFg: string;
	noticeBg: string;
	noticeFg: string;
	tagBg: string; // tag chips
	tagFg: string;
	collectionBg: string; // collection chips
	collectionFg: string;
	noteBg: string; // "Why you saved it" box
	noteLabel: string;
	danger: string; // destructive actions (Delete)
	tint: string; // soft teal panel (the "Ask what these say" chip)
	chipBg: string; // unselected chips
	videoBg: string; // kind tiles: videos
	videoFg: string;
	noteFg: string;
	scrim: string; // behind bottom sheets
};

export const light: StacksPalette = {
	paper: '#F5F3EE',
	surface: '#FFFFFF',
	line: '#E6E2D9',
	line2: '#EFECE5',
	ink: '#1B1A17',
	ink2: '#4A4740',
	muted: '#6F6A60',
	brand: '#1C4A5A',
	brandFg: '#1C4A5A',
	onBrand: '#FFFFFF',
	mist: '#D3E3E7',
	successBg: '#E4F2EA',
	successFg: '#25603F',
	noticeBg: '#FBF1DF',
	noticeFg: '#7A5214',
	tagBg: '#E8F0F2',
	tagFg: '#1C4A5A',
	collectionBg: '#EFE7F7',
	collectionFg: '#5A3D7A',
	noteBg: '#FFF6D9',
	noteLabel: '#8A6A12',
	danger: '#B3261E',
	tint: '#E8F0F2',
	chipBg: '#FFFFFF',
	videoBg: '#FBF1DF',
	videoFg: '#B4321F',
	noteFg: '#8A6A12',
	scrim: 'rgba(27,26,23,0.35)',
};

export const dark: StacksPalette = {
	paper: '#141412',
	surface: '#1C1C1A',
	line: '#302E2A',
	line2: '#262522',
	ink: '#EEECE7',
	ink2: '#C0BBB2',
	muted: '#A39E94',
	brand: '#2A6A7E',
	brandFg: '#7DBFD0',
	onBrand: '#FFFFFF',
	mist: '#24505D',
	successBg: '#1E3A2A',
	successFg: '#8FD0A8',
	noticeBg: '#3A2E17',
	noticeFg: '#E8C789',
	tagBg: '#1E3A42',
	tagFg: '#9FD0DC',
	collectionBg: '#33284A',
	collectionFg: '#CDB8E8',
	noteBg: '#3A3218',
	noteLabel: '#E3C46A',
	danger: '#F2B8B5',
	tint: '#1E3740',
	chipBg: '#1C1C1A',
	videoBg: '#3A2420',
	videoFg: '#F0A090',
	noteFg: '#E8CF89',
	scrim: 'rgba(0,0,0,0.55)',
};

/** Loaded in app/_layout.tsx with useFonts. */
export const SERIF = 'InstrumentSerif';

export const space = {xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24} as const;
export const radius = {sm: 10, md: 14, lg: 16, pill: 999} as const;

export const type = {
	screenTitle: {fontFamily: SERIF, fontSize: 34, lineHeight: 38},
	sectionTitle: {fontFamily: SERIF, fontSize: 24, lineHeight: 28},
	cardTitle: {fontFamily: SERIF, fontSize: 23, lineHeight: 26},
	detailTitle: {fontFamily: SERIF, fontSize: 34, lineHeight: 36},
	reading: {fontSize: 15, lineHeight: 24},
	body: {fontSize: 14, lineHeight: 21},
	itemTitle: {fontSize: 14.5, lineHeight: 19, fontWeight: '500' as const},
	caption: {fontSize: 12.5, lineHeight: 17},
	label: {fontSize: 12, letterSpacing: 0.9, textTransform: 'uppercase' as const},
	rowTitle: {fontSize: 14, lineHeight: 18, fontWeight: '500' as const},
	meta: {fontSize: 12, lineHeight: 16},
	chip: {fontSize: 13},
};

/** Sizes shared by the Search and Library lists (Search.dc.html mockup). */
export const sizes = {searchBox: 46, chip: 32, tile: 44, tileRadius: 9} as const;

export function useStacksTheme() {
	const scheme = useColorScheme();
	const c = scheme === 'dark' ? dark : light;
	return {c, isDark: scheme === 'dark', space, radius, type, sizes};
}
