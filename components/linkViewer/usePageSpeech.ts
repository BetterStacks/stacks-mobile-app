/**
 * Listen in the link card: reads the page's main text (lib/pageText.ts) and speaks it paragraph
 * by paragraph with expo-speech, as app/web-view.tsx does.
 */
import {useCallback, useEffect, useRef, useState} from 'react';
import * as Speech from 'expo-speech';
import {EXTRACT_TEXT_SCRIPT} from '@/lib/pageText';

export type SpeechState = 'off' | 'reading' | 'speaking' | 'paused' | 'failed';

const MAX_CHARS = 4000;

export function usePageSpeech(inject: (js: string) => void) {
	const [state, setState] = useState<SpeechState>('off');
	const paragraphs = useRef<string[]>([]);
	const index = useRef(0);
	const run = useRef(0); // bumps on stop, so callbacks from an older run do nothing

	// Speaks paragraph i, then the next ones; a plain function so it can call itself.
	const speakFrom = useCallback((start: number, token: number) => {
		const step = (i: number) => {
			if (token !== run.current) return;
			const list = paragraphs.current;
			while (i < list.length && !list[i].trim()) i++;
			if (i >= list.length) {
				setState('paused');
				index.current = 0;
				return;
			}
			index.current = i;
			Speech.speak(list[i], {
				language: 'en-US',
				onStart: () => {
					if (token === run.current) setState('speaking');
				},
				onDone: () => step(i + 1),
				onError: () => step(i + 1),
			});
		};
		step(start);
	}, []);

	/** Starts reading the page (or resumes where it stopped). */
	const play = useCallback(() => {
		if (paragraphs.current.length) {
			Speech.stop();
			const token = ++run.current;
			setState('speaking');
			speakFrom(index.current, token);
			return;
		}
		setState('reading');
		inject(EXTRACT_TEXT_SCRIPT);
	}, [inject, speakFrom]);

	const pause = useCallback(() => {
		run.current++;
		Speech.stop();
		setState('paused');
	}, []);

	const close = useCallback(() => {
		run.current++;
		Speech.stop();
		setState('off');
	}, []);

	/** A new page: forget what was read. */
	const reset = useCallback(() => {
		run.current++;
		Speech.stop();
		paragraphs.current = [];
		index.current = 0;
		setState('off');
	}, []);

	/** Feed WebView messages here; returns true when the message was the page text. */
	const onMessage = useCallback(
		(raw: string): boolean => {
			let data: any;
			try {
				data = JSON.parse(raw);
			} catch {
				return false;
			}
			if (!data || (typeof data.content !== 'string' && !data.error)) return false;
			if (data.error || !data.content.trim()) {
				setState('failed');
				return true;
			}
			let text: string = data.content;
			if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS) + '... The rest of the page was left out.';
			paragraphs.current = text.split('\n');
			index.current = 0;
			const token = ++run.current;
			speakFrom(0, token);
			return true;
		},
		[speakFrom],
	);

	useEffect(() => () => {
		run.current++;
		Speech.stop();
	}, []);

	return {state, play, pause, close, reset, onMessage};
}
