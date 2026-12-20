/**
 * The one way to open a save's detail screen (app/save/[id].tsx). Other screens rely on this
 * contract: router.push({pathname: '/save/[id]', params: {id: String(id)}}), where id is the save's
 * repository link id (LinkType.id in GraphQL).
 *
 * Takes the router so it works with both expo-router's `router` and `useRouter()`.
 */
import {fileRoute, isOfficeUpload} from '../officeDocs';
import {isWebSave, measureFrom, openLink} from '../linkViewer';

export type SaveRoute = {pathname: '/save/[id]'; params: {id: string}};

export type RouterLike = {push: (href: any) => void};

export function saveRoute(id: string | number): SaveRoute {
	return {pathname: '/save/[id]', params: {id: String(id)}};
}

export function openSave(router: RouterLike, id: string | number | null | undefined): boolean {
	if (id === null || id === undefined || String(id).trim() === '') return false;
	router.push(saveRoute(id));
	return true;
}

/**
 * A card tap: uploaded office documents (Word, PowerPoint, Excel, CSV) go straight to the document
 * viewer (app/file/[id].tsx); everything else opens the detail screen as before.
 */
export function openSaveOrDocument(
	router: RouterLike,
	s: {id: string | number | null | undefined; is_uploaded_file?: boolean | null; title?: string | null; target_url?: string | null},
): boolean {
	if (s.id === null || s.id === undefined || String(s.id).trim() === '') return false;
	if (isOfficeUpload(s)) {
		router.push(fileRoute(s.id, s.title));
		return true;
	}
	return openSave(router, s.id);
}

type TappedSave = {
	id: string | number | null | undefined;
	title?: string | null;
	target_url?: string | null;
	image_url?: string | null;
	heart_count?: number | null;
	is_user_page?: boolean | null;
	user_page?: unknown;
	is_quick_note?: boolean | null;
	is_voice_note?: boolean | null;
	is_uploaded_file?: boolean | null;
};

/**
 * A card tap, X style: a web save opens its page with the card docked at the bottom (the dock
 * expands to the detail screen). Pages, notes, voice notes, files and documents open as before.
 * Pass the press event so the card can fly from where it was tapped.
 */
export function openSaveOrLink(router: RouterLike, s: TappedSave, pressEvent?: unknown): boolean {
	if (s.id === null || s.id === undefined || String(s.id).trim() === '') return false;
	if (!isWebSave(s) || isOfficeUpload(s)) return openSaveOrDocument(router, s);
	const id = s.id;
	const url = String(s.target_url);
	measureFrom(pressEvent).then(from =>
		openLink({url, title: s.title, saveId: id, save: {id, title: s.title, image_url: s.image_url, heart_count: s.heart_count}, from}),
	);
	return true;
}

/** The Ask tab with this save attached (the Ask screen reads `about`). */
export function askAboutRoute(id: string | number) {
	return {pathname: '/dashboard/ai' as const, params: {about: String(id)}};
}
