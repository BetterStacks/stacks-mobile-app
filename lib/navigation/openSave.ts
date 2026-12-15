/**
 * The one way to open a save's detail screen (app/save/[id].tsx). Other screens rely on this
 * contract: router.push({pathname: '/save/[id]', params: {id: String(id)}}), where id is the save's
 * repository link id (LinkType.id in GraphQL).
 *
 * Takes the router so it works with both expo-router's `router` and `useRouter()`.
 */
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

/** The Ask tab with this save attached (the Ask screen reads `about`). */
export function askAboutRoute(id: string | number) {
	return {pathname: '/dashboard/ai' as const, params: {about: String(id)}};
}
