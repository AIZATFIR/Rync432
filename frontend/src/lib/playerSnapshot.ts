import { getTrackCapability, type TrackCapability } from './sourceCapability';
import type { AudioImportResult, LegacyApp, LegacyTrack, PlayerStateChange } from './legacy';

export type PlayerPeerSnapshot = {
  id?: string;
  readiness?: string;
  readinessTrackId?: string;
  audioRoute?: string;
  deviceName?: string;
  isHost?: boolean;
};

export type PlayerTrackSnapshot = LegacyTrack & { capability: TrackCapability };

export type PlayerSnapshot = {
  track: PlayerTrackSnapshot | null;
  playing: boolean;
  position: number;
  duration: number;
  queue: PlayerTrackSnapshot[];
  peers: PlayerPeerSnapshot[];
  isHost: boolean;
  roomId: string | null;
  volume: number;
  repeatMode: 'off' | 'all' | 'one';
  shuffle: boolean;
};

export const EMPTY_PLAYER_SNAPSHOT: PlayerSnapshot = {
  track: null,
  playing: false,
  position: 0,
  duration: 0,
  queue: [],
  peers: [],
  isHost: false,
  roomId: null,
  volume: 1,
  repeatMode: 'off',
  shuffle: false,
};

export type PlayerSnapshotStore = {
  getSnapshot(): PlayerSnapshot;
  subscribe(listener: () => void): () => void;
  publish(snapshot: PlayerSnapshot): void;
};

export type PlayerController = {
  getSnapshot(): PlayerSnapshot;
  subscribe(listener: (change?: PlayerStateChange) => void): () => void;
  navigate(view: string): void;
  play(track: LegacyTrack): Promise<void>;
  togglePlayback(): void;
  seek(position: number): void;
  setVolume(volume: number): void;
  previous(): Promise<unknown>;
  next(): Promise<unknown>;
  setPlaybackOptions(options: { repeatMode?: string; shuffle?: boolean }): void;
  addToSoloQueue(track: LegacyTrack): void;
  addToRoomQueue(track: LegacyTrack): Promise<unknown>;
  waitForQueueAcknowledgement(queueItemId: string): Promise<boolean>;
  removeQueueItem(queueItemId: string): Promise<boolean>;
  moveQueueItem(queueItemId: string, direction: number): Promise<boolean>;
  clearUpcomingQueue(): Promise<void>;
  hasQueueUndo(): boolean;
  restoreQueueUndo(): Promise<void>;
  createRoom(): Promise<void>;
  joinRoom(code: string): Promise<void>;
  leaveRoom(): void;
  requestRoomControl(action: string, details?: Record<string, unknown>): boolean;
  playRoomQueueItem(queueItemId: string): Promise<unknown>;
  getLibrarySnapshot(): Promise<{ favorites: LegacyTrack[]; recent: LegacyTrack[]; files: LegacyTrack[]; playlists: Array<{ id: string; name: string; tracks?: LegacyTrack[] }> }>;
  addFavorite(track: LegacyTrack): Promise<unknown>;
  removeFavorite(trackId: string): Promise<unknown>;
  addTrackToPlaylist(playlistId: string, track: LegacyTrack): Promise<unknown>;
  removeTrackFromPlaylist(playlistId: string, trackId: string): Promise<unknown>;
  createPlaylist(name: string): Promise<unknown>;
  renamePlaylist(playlistId: string, name: string): Promise<unknown>;
  deletePlaylist(playlistId: string): Promise<unknown>;
  playPlaylist(playlist: { id: string; name: string; tracks?: LegacyTrack[] }): Promise<void>;
  search(query: string, signal?: AbortSignal): Promise<LegacyTrack[]>;
  fetchHomeChart(options?: { refresh?: boolean; signal?: AbortSignal }): Promise<LegacyTrack[]>;
  resolveAudioSource(input: string): Promise<Record<string, unknown>>;
  importAudioFiles(files: FileList | File[]): Promise<AudioImportResult[]>;
  playResolvedAudio(track: LegacyTrack): Promise<void>;
};

export function createPlayerSnapshotStore(initialSnapshot = EMPTY_PLAYER_SNAPSHOT): PlayerSnapshotStore {
  let snapshot = initialSnapshot;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(nextSnapshot) {
      if (nextSnapshot === snapshot) return;
      snapshot = nextSnapshot;
      listeners.forEach(listener => listener());
    },
  };
}

export function readPlayerSnapshot(app: LegacyApp | null): PlayerSnapshot | null {
  if (!app) return null;
  const { uiManager, socketClient, audioEngine } = app;
  const { cloudMesh } = socketClient;
  const roomId = socketClient.roomId;
  const rawTrack = (roomId ? cloudMesh.lastKnownTrack : uiManager.currentTrack) || null;
  const track = rawTrack ? { ...rawTrack, capability: getTrackCapability(rawTrack, { roomShared: Boolean(roomId) }) } : null;
  const rawQueue = roomId ? cloudMesh.lastKnownQueue || [] : uiManager.soloQueue || [];
  const queue = rawQueue.map(item => ({ ...item, capability: getTrackCapability(item, { roomShared: Boolean(roomId) }) }));
  const repeatMode = uiManager.repeatMode === 'all' || uiManager.repeatMode === 'one'
    ? uiManager.repeatMode
    : 'off';

  return {
    track,
    playing: uiManager.isPlayingState,
    position: audioEngine.getCurrentPlaybackPosition?.() || 0,
    duration: audioEngine.currentTrackDuration || Number(track?.duration) || 0,
    queue,
    peers: [...(cloudMesh.localPeersMap?.values?.() || [])].map(peer => ({ ...peer })),
    isHost: socketClient.isHost,
    roomId,
    volume: audioEngine.volume ?? 1,
    repeatMode,
    shuffle: Boolean(uiManager.shuffle),
  };
}

export function createPlayerController(app: LegacyApp): PlayerController {
  const notifyStateChange = () => app.notifyStateChange?.('library');
  const afterLibraryMutation = async <T>(operation: () => Promise<T>): Promise<T> => {
    const result = await operation();
    if (result !== false) notifyStateChange();
    return result;
  };
  return {
    getSnapshot: () => readPlayerSnapshot(app) || EMPTY_PLAYER_SNAPSHOT,
    subscribe: listener => app.subscribe?.(listener) || (() => {}),
    navigate: view => app.uiManager.setView(view),
    play: track => app.uiManager.playLibraryTrack(track),
    togglePlayback: () => app.uiManager.togglePlayback(),
    seek: position => app.uiManager.seekPlaybackTo(position),
    setVolume: volume => app.audioEngine.setVolume(volume),
    previous: () => app.uiManager.goToPreviousTrack(),
    next: () => app.uiManager.goToNextTrack(),
    setPlaybackOptions: options => app.uiManager.requestPlaybackOptions(options),
    addToSoloQueue: track => app.uiManager.addToSoloQueue(track),
    addToRoomQueue: track => app.socketClient.addToQueue(track),
    waitForQueueAcknowledgement: queueItemId => app.socketClient.cloudMesh.waitForQueueItemAcknowledgement(queueItemId),
    removeQueueItem: queueItemId => app.uiManager.removeQueueItemWithUndo(queueItemId),
    moveQueueItem: (queueItemId, direction) => app.uiManager.moveQueueItemByIdWithAck(queueItemId, direction),
    clearUpcomingQueue: () => app.uiManager.clearUpcomingQueue(),
    hasQueueUndo: () => Boolean(app.uiManager.pendingQueueUndo?.length),
    restoreQueueUndo: () => app.uiManager.restoreQueueUndo(),
    createRoom: () => app.socketClient.createRoom(),
    joinRoom: code => app.uiManager.joinRoom(code),
    leaveRoom: () => app.socketClient.leaveRoom(),
    requestRoomControl: (action, details) => app.socketClient.requestControl(action, details),
    playRoomQueueItem: queueItemId => app.socketClient.playQueueItem(queueItemId, true),
    getLibrarySnapshot: async () => {
      const [favorites, recent, files, playlists] = await Promise.all([
        app.uiManager.localLibrary.getFavorites(),
        app.uiManager.localLibrary.getRecentHistory(30),
        app.uiManager.localLibrary.getLocalAudioTracks(),
        app.uiManager.localLibrary.getPlaylists(),
      ]);
      return { favorites, recent, files, playlists };
    },
    addFavorite: track => afterLibraryMutation(() => app.uiManager.localLibrary.addFavorite(track)),
    removeFavorite: trackId => afterLibraryMutation(() => app.uiManager.localLibrary.removeFavorite(trackId)),
    addTrackToPlaylist: (playlistId, track) => afterLibraryMutation(() => app.uiManager.localLibrary.addTrackToPlaylist(playlistId, track)),
    removeTrackFromPlaylist: (playlistId, trackId) => afterLibraryMutation(() => app.uiManager.localLibrary.removeTrackFromPlaylist(playlistId, trackId)),
    createPlaylist: name => afterLibraryMutation(() => app.uiManager.localLibrary.createPlaylist(name)),
    renamePlaylist: (playlistId, name) => afterLibraryMutation(() => app.uiManager.localLibrary.renamePlaylist(playlistId, name)),
    deletePlaylist: playlistId => afterLibraryMutation(() => app.uiManager.localLibrary.deletePlaylist(playlistId)),
    playPlaylist: playlist => app.uiManager.playPlaylist(playlist),
    search: (query, signal) => app.uiManager.fetchYoutubeSearch(query, signal),
    fetchHomeChart: options => app.uiManager.fetchHomeChart(options),
    resolveAudioSource: input => app.uiManager.musicSourceManager.resolve(input),
    importAudioFiles: async files => {
      const results = await app.uiManager.handleAudioFiles(files);
      if (results.some(result => result.saved)) notifyStateChange();
      return results;
    },
    playResolvedAudio: track => app.uiManager.playResolvedAudio(track),
  };
}

const playerControllers = new WeakMap<LegacyApp, PlayerController>();

export function getPlayerController(app: LegacyApp): PlayerController {
  const existing = playerControllers.get(app);
  if (existing) return existing;
  const controller = createPlayerController(app);
  playerControllers.set(app, controller);
  return controller;
}
