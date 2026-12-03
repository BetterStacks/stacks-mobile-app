import { createAudioPlayer, type AudioPlayer, type AudioStatus } from 'expo-audio';

// expo-av was removed after Expo SDK 54. This keeps the small part of its Sound API that the
// app used (milliseconds, async methods, a status callback) on top of expo-audio's player.

export type LegacyPlaybackStatus = {
  isLoaded: boolean;
  isPlaying: boolean;
  positionMillis: number;
  durationMillis: number;
  didJustFinish: boolean;
};

export type LegacySound = {
  playAsync: () => Promise<void>;
  pauseAsync: () => Promise<void>;
  stopAsync: () => Promise<void>;
  setPositionAsync: (millis: number) => Promise<void>;
  getStatusAsync: () => Promise<LegacyPlaybackStatus>;
  unloadAsync: () => Promise<void>;
};

const toLegacy = (status: Pick<AudioStatus, 'isLoaded' | 'playing' | 'currentTime' | 'duration'> & { didJustFinish?: boolean }): LegacyPlaybackStatus => ({
  isLoaded: status.isLoaded,
  isPlaying: status.playing,
  positionMillis: Math.round((status.currentTime || 0) * 1000),
  durationMillis: Math.round((status.duration || 0) * 1000),
  didJustFinish: !!status.didJustFinish,
});

export async function createSoundAsync(
  source: { uri: string },
  options: { shouldPlay?: boolean } = {},
  onStatus?: (status: LegacyPlaybackStatus) => void,
): Promise<{ sound: LegacySound }> {
  const player: AudioPlayer = createAudioPlayer(source, { updateInterval: 250 });
  const subscription = onStatus
    ? player.addListener('playbackStatusUpdate', (status) => onStatus(toLegacy(status)))
    : null;

  if (options.shouldPlay) player.play();

  const sound: LegacySound = {
    playAsync: async () => player.play(),
    pauseAsync: async () => player.pause(),
    stopAsync: async () => {
      player.pause();
      await player.seekTo(0);
    },
    setPositionAsync: async (millis) => {
      await player.seekTo(millis / 1000);
    },
    getStatusAsync: async () =>
      toLegacy({ isLoaded: player.isLoaded, playing: player.playing, currentTime: player.currentTime, duration: player.duration }),
    unloadAsync: async () => {
      subscription?.remove();
      player.remove();
    },
  };

  return { sound };
}
