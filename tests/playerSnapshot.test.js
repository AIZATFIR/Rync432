import { describe, expect, it, vi } from 'vitest';
import { createPlayerController, createPlayerSnapshotStore, readPlayerSnapshot } from '../frontend/src/lib/playerSnapshot.ts';

describe('typed player snapshot adapter', () => {
  it('keeps one snapshot reference until a new state is published', () => {
    const store = createPlayerSnapshotStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    const next = { ...store.getSnapshot(), playing: true };

    expect(store.getSnapshot()).toBe(store.getSnapshot());
    store.publish(next);
    expect(store.getSnapshot()).toBe(next);
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
  });

  it('uses the solo player state and returns a stable UI-ready shape', () => {
    const track = { id: 'track-a', name: 'A', duration: 90 };
    const runtime = {
      uiManager: { currentTrack: track, isPlayingState: true, soloQueue: [track], repeatMode: 'all', shuffle: true },
      socketClient: { roomId: null, isHost: false, cloudMesh: { lastKnownTrack: null, lastKnownQueue: [], localPeersMap: new Map() } },
      audioEngine: { getCurrentPlaybackPosition: () => 23, currentTrackDuration: 91, volume: 0.7 }
    };

    expect(readPlayerSnapshot(runtime)).toEqual({
      track: { ...track, capability: 'unsupported' }, playing: true, position: 23, duration: 91, queue: [{ ...track, capability: 'unsupported' }], peers: [],
      isHost: false, roomId: null, volume: 0.7, repeatMode: 'all', shuffle: true
    });
  });

  it('uses the canonical room track and queue instead of solo state', () => {
    const roomTrack = { id: 'room-track', name: 'Room track' };
    const roomQueue = [{ id: 'queue-track', name: 'Queue track' }];
    const runtime = {
      uiManager: { currentTrack: { id: 'solo-track', name: 'Solo track' }, isPlayingState: false, soloQueue: [], repeatMode: 'off', shuffle: false },
      socketClient: { roomId: 'AB12', isHost: true, cloudMesh: { lastKnownTrack: roomTrack, lastKnownQueue: roomQueue, localPeersMap: new Map([['peer-1', { deviceName: 'Phone', readiness: 'READY' }]]) } },
      audioEngine: { getCurrentPlaybackPosition: () => 8, currentTrackDuration: 0, volume: 1 }
    };

    const snapshot = readPlayerSnapshot(runtime);
    expect(snapshot.track).toMatchObject({ ...roomTrack, capability: 'unsupported' });
    expect(snapshot.queue).toMatchObject([{ ...roomQueue[0], capability: 'unsupported' }]);
    expect(snapshot.peers[0]).toMatchObject({ deviceName: 'Phone', readiness: 'READY' });
    expect(snapshot.duration).toBe(0);
    expect(snapshot.roomId).toBe('AB12');
  });

  it('exposes transport and navigation through a typed controller boundary', () => {
    const track = { id: 'track-controller', name: 'Controller track' };
    const runtime = {
      uiManager: {
        setView: vi.fn(), playLibraryTrack: vi.fn(), togglePlayback: vi.fn(), seekPlaybackTo: vi.fn(),
        goToNextTrack: vi.fn(), goToPreviousTrack: vi.fn(), requestPlaybackOptions: vi.fn(),
        removeQueueItemWithUndo: vi.fn(async () => true), moveQueueItemByIdWithAck: vi.fn(async () => true),
        addToSoloQueue: vi.fn(), clearUpcomingQueue: vi.fn(async () => {}),
        restoreQueueUndo: vi.fn(async () => {}), pendingQueueUndo: [{ id: 'undo' }], joinRoom: vi.fn(async () => {})
      },
      socketClient: { roomId: null, isHost: false, addToQueue: vi.fn(async () => true), createRoom: vi.fn(async () => {}), leaveRoom: vi.fn(), requestControl: vi.fn(() => true), playQueueItem: vi.fn(async () => true), cloudMesh: { lastKnownTrack: null, lastKnownQueue: [], localPeersMap: new Map(), waitForQueueItemAcknowledgement: vi.fn(async () => true) } },
      audioEngine: { getCurrentPlaybackPosition: () => 0, currentTrackDuration: 0, volume: 1, setVolume: vi.fn() },
      subscribe: vi.fn(() => () => {})
    };
    const controller = createPlayerController(runtime);

    controller.navigate('search');
    controller.play(track);
    controller.togglePlayback();
    controller.seek(12);
    controller.setVolume(0.4);
    controller.previous();
    controller.next();
    controller.setPlaybackOptions({ repeatMode: 'one', shuffle: true });
    controller.addToSoloQueue(track);
    controller.addToRoomQueue(track);
    controller.waitForQueueAcknowledgement(track.id);
    controller.removeQueueItem(track.id);
    controller.moveQueueItem(track.id, 1);
    controller.clearUpcomingQueue();
    controller.restoreQueueUndo();
    controller.createRoom();
    controller.joinRoom('AB12');
    controller.leaveRoom();
    controller.requestRoomControl('play_queue_item', { queueId: track.id });
    controller.playRoomQueueItem(track.id);

    expect(runtime.uiManager.setView).toHaveBeenCalledWith('search');
    expect(runtime.uiManager.playLibraryTrack).toHaveBeenCalledWith(track);
    expect(runtime.uiManager.togglePlayback).toHaveBeenCalledOnce();
    expect(runtime.uiManager.seekPlaybackTo).toHaveBeenCalledWith(12);
    expect(runtime.audioEngine.setVolume).toHaveBeenCalledWith(0.4);
    expect(runtime.uiManager.goToPreviousTrack).toHaveBeenCalledOnce();
    expect(runtime.uiManager.goToNextTrack).toHaveBeenCalledOnce();
    expect(runtime.uiManager.requestPlaybackOptions).toHaveBeenCalledWith({ repeatMode: 'one', shuffle: true });
    expect(runtime.uiManager.addToSoloQueue).toHaveBeenCalledWith(track);
    expect(runtime.socketClient.addToQueue).toHaveBeenCalledWith(track);
    expect(runtime.socketClient.cloudMesh.waitForQueueItemAcknowledgement).toHaveBeenCalledWith(track.id);
    expect(runtime.uiManager.removeQueueItemWithUndo).toHaveBeenCalledWith(track.id);
    expect(runtime.uiManager.moveQueueItemByIdWithAck).toHaveBeenCalledWith(track.id, 1);
    expect(runtime.uiManager.clearUpcomingQueue).toHaveBeenCalledOnce();
    expect(runtime.uiManager.restoreQueueUndo).toHaveBeenCalledOnce();
    expect(controller.hasQueueUndo()).toBe(true);
    expect(runtime.socketClient.createRoom).toHaveBeenCalledOnce();
    expect(runtime.uiManager.joinRoom).toHaveBeenCalledWith('AB12');
    expect(runtime.socketClient.leaveRoom).toHaveBeenCalledOnce();
    expect(runtime.socketClient.requestControl).toHaveBeenCalledWith('play_queue_item', { queueId: track.id });
    expect(runtime.socketClient.playQueueItem).toHaveBeenCalledWith(track.id, true);
  });

  it('exposes library reads and playlist/favorite mutations through the controller', async () => {
    const track = { id: 'library-track', name: 'Saved track' };
    const playlist = { id: 'mix-1', name: 'Night mix', tracks: [track] };
    const library = {
      getFavorites: vi.fn(async () => [track]), getRecentHistory: vi.fn(async () => [track]),
      getLocalAudioTracks: vi.fn(async () => [track]), getPlaylists: vi.fn(async () => [playlist]),
      addFavorite: vi.fn(async () => {}), removeFavorite: vi.fn(async () => {}),
      addTrackToPlaylist: vi.fn(async () => {}), removeTrackFromPlaylist: vi.fn(async () => {}),
      createPlaylist: vi.fn(async () => {}), renamePlaylist: vi.fn(async () => {}), deletePlaylist: vi.fn(async () => {})
    };
    const runtime = {
      uiManager: { localLibrary: library, playPlaylist: vi.fn(async () => {}) },
      socketClient: { roomId: null, isHost: false, cloudMesh: { lastKnownTrack: null, lastKnownQueue: [], localPeersMap: new Map() } },
      audioEngine: { getCurrentPlaybackPosition: () => 0, currentTrackDuration: 0, volume: 1 }
    };
    const controller = createPlayerController(runtime);

    await expect(controller.getLibrarySnapshot()).resolves.toEqual({ favorites: [track], recent: [track], files: [track], playlists: [playlist] });
    await controller.addFavorite(track);
    await controller.removeFavorite(track.id);
    await controller.addTrackToPlaylist(playlist.id, track);
    await controller.removeTrackFromPlaylist(playlist.id, track.id);
    await controller.createPlaylist(playlist.name);
    await controller.renamePlaylist(playlist.id, 'New name');
    await controller.deletePlaylist(playlist.id);
    await controller.playPlaylist(playlist);

    expect(library.addFavorite).toHaveBeenCalledWith(track);
    expect(library.removeFavorite).toHaveBeenCalledWith(track.id);
    expect(library.addTrackToPlaylist).toHaveBeenCalledWith(playlist.id, track);
    expect(library.removeTrackFromPlaylist).toHaveBeenCalledWith(playlist.id, track.id);
    expect(library.createPlaylist).toHaveBeenCalledWith(playlist.name);
    expect(library.renamePlaylist).toHaveBeenCalledWith(playlist.id, 'New name');
    expect(library.deletePlaylist).toHaveBeenCalledWith(playlist.id);
    expect(runtime.uiManager.playPlaylist).toHaveBeenCalledWith(playlist);
  });

  it('notifies subscribers after library changes instead of requiring UI polling', async () => {
    const library = {
      getFavorites: vi.fn(async () => []), getRecentHistory: vi.fn(async () => []),
      getLocalAudioTracks: vi.fn(async () => []), getPlaylists: vi.fn(async () => []),
      addFavorite: vi.fn(async () => true), removeFavorite: vi.fn(async () => true),
      addTrackToPlaylist: vi.fn(async () => true), removeTrackFromPlaylist: vi.fn(async () => true),
      createPlaylist: vi.fn(async () => true), renamePlaylist: vi.fn(async () => true), deletePlaylist: vi.fn(async () => true)
    };
    const notifyStateChange = vi.fn();
    const runtime = {
      uiManager: { localLibrary: library, playPlaylist: vi.fn(async () => {}) },
      socketClient: { roomId: null, isHost: false, cloudMesh: { lastKnownTrack: null, lastKnownQueue: [], localPeersMap: new Map() } },
      audioEngine: { getCurrentPlaybackPosition: () => 0, currentTrackDuration: 0, volume: 1 },
      notifyStateChange
    };
    const controller = createPlayerController(runtime);
    const track = { id: 'changed-track', name: 'Changed track' };

    await controller.addFavorite(track);
    await controller.removeFavorite(track.id);
    await controller.addTrackToPlaylist('mix', track);
    await controller.removeTrackFromPlaylist('mix', track.id);
    await controller.createPlaylist('Mix');
    await controller.renamePlaylist('mix', 'New mix');
    await controller.deletePlaylist('mix');

    expect(notifyStateChange).toHaveBeenCalledTimes(7);
    expect(notifyStateChange).toHaveBeenNthCalledWith(1, 'library');
    expect(notifyStateChange).toHaveBeenLastCalledWith('library');
  });

  it('exposes discovery, source resolution and file import through the controller', async () => {
    const track = { id: 'source-track', name: 'Source track' };
    const files = [{ name: 'one.wav' }];
    const runtime = {
      uiManager: {
        fetchYoutubeSearch: vi.fn(async () => [track]), fetchHomeChart: vi.fn(async () => [track]),
        handleAudioFiles: vi.fn(async () => [{ file: 'one.wav', success: true, saved: true }]), playResolvedAudio: vi.fn(async () => {}),
        musicSourceManager: { resolve: vi.fn(async () => ({ trackId: track.id, title: track.name, playableUrl: 'https://audio.example/track.wav' })) }
      },
      socketClient: { roomId: null, isHost: false, cloudMesh: { lastKnownTrack: null, lastKnownQueue: [], localPeersMap: new Map() } },
      audioEngine: { getCurrentPlaybackPosition: () => 0, currentTrackDuration: 0, volume: 1 }
    };
    const controller = createPlayerController(runtime);

    await expect(controller.search('artist song')).resolves.toEqual([track]);
    await expect(controller.fetchHomeChart({ refresh: true })).resolves.toEqual([track]);
    await expect(controller.resolveAudioSource('https://audio.example/track.wav')).resolves.toMatchObject({ trackId: track.id });
    await controller.importAudioFiles(files);
    await controller.playResolvedAudio(track);

    expect(runtime.uiManager.fetchYoutubeSearch).toHaveBeenCalledWith('artist song', undefined);
    expect(runtime.uiManager.fetchHomeChart).toHaveBeenCalledWith({ refresh: true });
    expect(runtime.uiManager.musicSourceManager.resolve).toHaveBeenCalledWith('https://audio.example/track.wav');
    expect(runtime.uiManager.handleAudioFiles).toHaveBeenCalledWith(files);
    expect(runtime.uiManager.playResolvedAudio).toHaveBeenCalledWith(track);
  });
});

describe('snapshot source capability', () => {
  it('annotates solo and shared queue tracks without changing room authority', () => {
    const roomFile = { id: 'room-file', name: 'Room audio', sourceType: 'local-file', audioUrl: '' };
    const metadata = { id: 'yt-track', name: 'Metadata', sourceType: 'youtube', sourceUrl: 'https://youtube.com/watch?v=abcdefghijk' };
    const runtime = {
      uiManager: { currentTrack: { id: 'solo-file', name: 'Solo audio', sourceType: 'local-file' }, isPlayingState: false, soloQueue: [{ id: 'solo-file', name: 'Solo audio', sourceType: 'local-file' }], repeatMode: 'off', shuffle: false },
      socketClient: { roomId: 'AB12', isHost: true, cloudMesh: { lastKnownTrack: roomFile, lastKnownQueue: [roomFile, metadata], localPeersMap: new Map() } },
      audioEngine: { getCurrentPlaybackPosition: () => 0, currentTrackDuration: 0, volume: 1 }
    };
    const snapshot = readPlayerSnapshot(runtime);
    expect(snapshot.track).toMatchObject({ id: 'room-file', capability: 'room-audio' });
    expect(snapshot.queue).toMatchObject([{ id: 'room-file', capability: 'room-audio' }, { id: 'yt-track', capability: 'metadata-only' }]);
    expect(snapshot.roomId).toBe('AB12');
  });
});
