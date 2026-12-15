import {useCallback} from 'react';
import type {ListViewToken as ViewToken} from 'react-native';
import {useSharedValue} from 'react-native-reanimated';

/**
 * What the app's save card (components/cardLink/CardLink) needs from the list it sits in: which
 * rows are on screen, so it can fade them in. Spread `listProps` onto the FlatList and pass
 * `viewableItems` to each CardLink. Same behaviour as components/cardLinkList/CardLinksList.
 */
const VIEWABILITY = {itemVisiblePercentThreshold: 1};

export function useCardVisibility() {
	const viewableItems = useSharedValue<ViewToken[]>([]);
	const onViewableItemsChanged = useCallback(({viewableItems: vItems}: {viewableItems: ViewToken[]}) => {
		viewableItems.set(vItems);
	}, [viewableItems]);
	return {viewableItems, listProps: {onViewableItemsChanged, viewabilityConfig: VIEWABILITY}};
}
