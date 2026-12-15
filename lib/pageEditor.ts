/**
 * The page editor screen (app/dashboard/pages/[id].tsx) opens the dashboard's /page route in a
 * WebView. These helpers build its URL and talk to it; pure, so they are tested with jest.
 */

export const PAGE_EDITOR_ORIGIN = 'https://app.betterstacks.com';

/** `theme` makes the web page match the app (it otherwise follows the system setting). */
export function pageEditorUrl(id: string, token: string, isDark: boolean): string {
	return `${PAGE_EDITOR_ORIGIN}/page?pageId=${id}&gqlToken=${token}&theme=${isDark ? 'dark' : 'light'}`;
}

/**
 * Injected before the screen closes: the page saves pending edits (window.stacksPageFlush, in the
 * dashboard's MobilePageEditor) and answers with a 'stacks-page-flushed' message.
 * Older deployments without the hook answer at once.
 */
export const FLUSH_PAGE_JS = `(function(){
	try {
		if (window.stacksPageFlush) { window.stacksPageFlush(); }
		else if (window.ReactNativeWebView) { window.ReactNativeWebView.postMessage(JSON.stringify({type:'stacks-page-flushed',ok:true})); }
	} catch (e) {
		if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({type:'stacks-page-flushed',ok:false}));
	}
})(); true;`;

/** How long the screen waits for the page to save before it closes anyway. */
export const FLUSH_TIMEOUT_MS = 2500;

export function isFlushedMessage(data: unknown): boolean {
	if (typeof data !== 'string') return false;
	try {
		return JSON.parse(data)?.type === 'stacks-page-flushed';
	} catch {
		return false;
	}
}
