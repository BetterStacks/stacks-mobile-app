import type {ImperativeRouter} from 'expo-router';

/** Opens a save's detail screen (app/save/[id]). Pass `router` from expo-router or useRouter(). */
export function openSave(router: ImperativeRouter, id: string | number) {
	router.push({ pathname: '/save/[id]', params: { id: String(id) } });
}
