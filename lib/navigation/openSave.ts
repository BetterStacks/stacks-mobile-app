import type {ImperativeRouter} from 'expo-router';

export function openSave(router: ImperativeRouter, id: string | number) {
	router.push({ pathname: '/save/[id]', params: { id: String(id) } });
}
