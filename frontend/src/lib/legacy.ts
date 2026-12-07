export type LegacyTrack = {
  id: string;
  name: string;
  artist?: string;
  duration?: number;
  thumbnail?: string;
  sourceType?: string;
  sourceId?: string;
  sourceUrl?: string;
  audioUrl?: string;
  queueItemId?: string;
  addedBy?: string;
  [key: string]: unknown;
};

export type AudioImportResult = {
  file: string;
  success: boolean;
  saved?: boolean;
  scope?: 'device' | 'device-only' | 'room';
  step?: 'save' | 'play' | 'share';
  error?: string;
};

export type PlayerStateChange = 'player' | 'library';

type LegacyLibrary = {
  getFavorites(): Promise<LegacyTrack[]>;
  getRecentHistory(limit?: number): Promise<Array<LegacyTrack & { timestamp?: number }>>;
  getLocalAudioTracks(): Promise<LegacyTrack[]>;
  getPlaylists(): Promise<Array<{ id: string; name: string; tracks?: LegacyTrack[] }>>;
  addFavorite(track: LegacyTrack): Promise<unknown>;
  removeFavorite(trackId: string): Promise<unknown>;
  addHistory(track: LegacyTrack): Promise<unknown>;
  createPlaylist(name: string): Promise<unknown>;
  addTrackToPlaylist(playlistId: string, track: LegacyTrack): Promise<unknown>;
  removeTrackFromPlaylist(playlistId: string, trackId: string): Promise<unknown>;
  renamePlaylist(playlistId: string, name: string): Promise<unknown>;
  deletePlaylist(playlistId: string): Promise<unknown>;
};

type LegacyManager = {
  currentTrack: LegacyTrack | null;
  isPlayingState: boolean;
  cachedQueue: LegacyTrack[];
  soloQueue: LegacyTrack[];
  pendingQueueUndo?: unknown[] | null;
  repeatMode: string;
  shuffle: boolean;
  currentView: string;
  musicSourceManager: { resolve(input: string): Promise<Record<string, unknown>> };
  localLibrary: LegacyLibrary;
  fetchYoutubeSearch(query: string, signal?: AbortSignal): Promise<LegacyTrack[]>;
  fetchHomeChart(options?: { refresh?: boolean; signal?: AbortSignal }): Promise<LegacyTrack[]>;
  playLibraryTrack(track: LegacyTrack): Promise<void>;
  playPlaylist(playlist: { id: string; name: string; tracks?: LegacyTrack[] }, options?: { shuffle?: boolean }): Promise<void>;
  playResolvedAudio(track: LegacyTrack): Promise<void>;
  togglePlayback(): void;
  goToNextTrack(): Promise<unknown>;
  goToPreviousTrack(): Promise<unknown>;
  setPlayState(playing: boolean): void;
  setView(view: string): void;
  setPlaybackOptions(options: { repeatMode?: string; shuffle?: boolean }): void;
  requestPlaybackOptions(options: { repeatMode?: string; shuffle?: boolean }): void;
  seekPlaybackTo(position: number): void;
  moveQueueItemById(id: string, direction: number): boolean;
  moveQueueItemByIdWithAck(id: string, direction: number): Promise<boolean>;
  addToSoloQueue(track: LegacyTrack): void;
  clearUpcomingQueue(): Promise<void>;
  removeQueueItemWithUndo(id: string): Promise<boolean>;
  restoreQueueUndo(): Promise<void>;
  renderQueue(queue?: LegacyTrack[]): void;
  joinRoom(code: string): Promise<void>;
  handleAudioFiles(files: FileList | File[]): Promise<AudioImportResult[]>;
  getDeviceName(): string;
};

type LegacyMesh = {
  lastKnownTrack: LegacyTrack | null;
  lastKnownQueue: LegacyTrack[];
  localPeersMap: Map<string, { readiness?: string; readinessTrackId?: string; audioRoute?: string; deviceName?: string; isHost?: boolean }>;
  waitForQueueItemAcknowledgement(queueItemId: string): Promise<boolean>;
};

type LegacySocket = {
  roomId: string | null;
  peerId: string | null;
  isHost: boolean;
  cloudMesh: LegacyMesh;
  createRoom(): Promise<void>;
  leaveRoom(): void;
  addToQueue(track: LegacyTrack): Promise<unknown>;
  playQueueItem(queueId: string, autoplay?: boolean): Promise<unknown>;
  removeFromQueue(id: string): Promise<unknown>;
  requestControl(action: string, details?: Record<string, unknown>): boolean;
};

type LegacyAudio = {
  audioBuffer: AudioBuffer | null;
  currentTrackDuration: number;
  volume: number;
  getCurrentPlaybackPosition(): number;
  setVolume(value: number): void;
};

export type LegacyApp = {
  uiManager: LegacyManager;
  socketClient: LegacySocket;
  audioEngine: LegacyAudio;
  youtubePlayer: { getCurrentTime(): number; pause(): void; playAt(id: string, time: number, offset: number): Promise<void> } | null;
  subscribe?(listener: (change?: PlayerStateChange) => void): () => void;
  notifyStateChange?(change?: PlayerStateChange): void;
};

declare global {
  interface Window { __ryncApp?: LegacyApp }
}

let bootPromise: Promise<LegacyApp> | null = null;

export function getLegacyApp() {
  return window.__ryncApp || null;
}

export async function bootLegacyApp(): Promise<LegacyApp> {
  if (window.__ryncApp) return window.__ryncApp;
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    const response = await fetch('/legacy-app.html');
    if (!response.ok) throw new Error('RUNTIME_UNAVAILABLE');
    const markup = await response.text();
    const legacyDocument = new DOMParser().parseFromString(markup, 'text/html');
    const shell = legacyDocument.querySelector<HTMLElement>('#appShell');
    if (!shell) throw new Error('PLAYER_RUNTIME_MISSING');
    const runtime = document.getElementById('rync-legacy-runtime');
    if (!runtime) throw new Error('PLAYER_RUNTIME_MOUNT_MISSING');
    runtime.replaceChildren(document.importNode(shell, true));
    await importRuntimeModule('/vendor/webawesome/webawesome.js');
    const { startApp } = await importRuntimeModule('/js/app.js') as { startApp(): unknown };
    return startApp() as LegacyApp;
  })().catch(error => {
    bootPromise = null;
    throw error;
  });
  return bootPromise;
}

const importRuntimeModule = (url: string) => new Function('url', 'return import(url)')(url) as Promise<unknown>;
