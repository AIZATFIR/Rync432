import { AudioEngine } from './audio/AudioEngine.js';
import { decodeRoomAudio } from './audio/roomAudioReadiness.js';
import { SocketClient } from './network/SocketClient.js';
import { UIManager } from './ui/UIManager.js';

function youtubeVideoId(track) {
  if (!track || track.sourceType !== 'youtube') return null;
  const sourceId = track.sourceId || track.youtubeVideoId || (track.id?.startsWith('yt_') ? track.id.slice(3) : track.id);
  return /^[A-Za-z0-9_-]{11}$/.test(sourceId || '') ? sourceId : null;
}

export async function joinRoomFromInvite(socketClient, roomId, deviceName, uiManager) {
  try {
    if (uiManager?.joinRoom) return await uiManager.joinRoom(roomId);
    return await socketClient.joinRoom(roomId, deviceName);
  } catch {
    return undefined;
  }
}

export function updateRoomUrl(roomId) {
  if (!globalThis.window?.location?.href || !globalThis.window.history?.replaceState) return false;
  const url = new URL(window.location.href);
  if (roomId) {
    const normalizedRoomId = String(roomId).trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(normalizedRoomId)) return false;
    url.searchParams.set('room', normalizedRoomId);
  } else {
    url.searchParams.delete('room');
  }
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  return true;
}

export class App {
  constructor() {
    this.socketClient = null;
    this.audioEngine = null;
    this.uiManager = null;
    this.youtubePlayer = null;
    this.wakeLock = null;
    this.stateListeners = new Set();
  }

  subscribe(listener) {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  notifyStateChange(change = 'player') {
    for (const listener of this.stateListeners) listener(change);
  }

  init() {
    this.socketClient = new SocketClient((type, payload) => this.handleNetworkEvent(type, payload));
    this.audioEngine = new AudioEngine(this.socketClient.clockSync);
    this.uiManager = new UIManager(this);
    this.uiManager.init();
    this.socketClient.connect();

    // Prevent accidental page reload / navigate away while in active room
    window.addEventListener('beforeunload', (e) => {
      if (this.socketClient && this.socketClient.roomId) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    // Global User Gesture Unlock for iOS Safari and Android Chrome
    const unlockAudio = () => {
      if (this.audioEngine) {
        this.audioEngine.ensureContext().catch(() => {});
      }
    };
    ['touchstart', 'touchend', 'click', 'keydown'].forEach(evt => {
      window.addEventListener(evt, unlockAudio, { passive: true });
    });

    const urlParams = new URLSearchParams(window.location.search);
    const roomParam = urlParams.get('room')?.trim().toUpperCase();
    if (/^[A-Z0-9]{4}$/.test(roomParam || '')) {
      setTimeout(() => {
        joinRoomFromInvite(this.socketClient, roomParam, this.uiManager.getDeviceName(), this.uiManager);
      }, 0);
    }
  }

  async requestWakeLock() {
    try {
      if ('wakeLock' in navigator) {
        this.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch (e) {}
  }

  async handleNetworkEvent(type, payload) {
    const { uiManager, audioEngine, socketClient } = this;

    switch (type) {
      case 'CONNECTED':
        uiManager.setConnected(true);
        break;

      case 'RECONNECTING':
        uiManager.setConnectionState('RECONNECTING');
        break;

      case 'DISCONNECTED':
        uiManager.setConnectionState('DISCONNECTED');
        break;

      case 'HOST_DISCONNECTED':
        uiManager.setHostDisconnected(true);
        break;

      case 'HOST_RECONNECTED':
        uiManager.setHostDisconnected(false);
        break;

      case 'ROOM_CREATED':
        updateRoomUrl(payload.roomId);
        uiManager.setRoomState(payload.roomId, true);
        uiManager.renderPeerList(payload.peers || [{ id: payload.peerId, isHost: true, deviceName: 'Master Speaker' }]);
        this.requestWakeLock();
        break;

      case 'ROOM_JOINED':
        updateRoomUrl(payload.roomId);
        uiManager.setRoomState(payload.roomId, payload.isHost);
        uiManager.renderPeerList(payload.peers || []);
        this.requestWakeLock();
        
        if (payload.currentTrack) {
          if (this.socketClient?.cloudMesh) {
            this.socketClient.cloudMesh.lastKnownTrack = payload.currentTrack;
          }
          uiManager.updateTrackUI(payload.currentTrack.name || 'Shared Track', payload.currentTrack.duration || 0, payload.currentTrack.thumbnail || '');
          if (youtubeVideoId(payload.currentTrack)) {
            uiManager.setView('room');
            this.socketClient.cloudMesh.loadTrackBuffer(payload.currentTrack);
          } else if (payload.currentTrack.isSynthetic) {
            audioEngine.generateSyntheticTrack();
          } else if (this.socketClient?.cloudMesh) {
            this.socketClient.cloudMesh.loadTrackBuffer(payload.currentTrack);
          }
        }

        if (payload.playbackState && payload.playbackState.isPlaying) {
          if (youtubeVideoId(payload.currentTrack)) {
            uiManager.setYouTubePlayerVisible(false);
            uiManager.setYouTubePlayerStatus('YouTube menyediakan metadata saja. Pilih audio file atau direct audio URL untuk diputar.');
            socketClient.cloudMesh.broadcastReadiness('FAILED', payload.currentTrack?.id || '', 'youtube');
          } else {
            audioEngine.schedulePlayAtServerTime(
              payload.playbackState.startServerTime,
              payload.playbackState.startOffsetSec || 0
            );
            uiManager.setPlayState(true);
          }
        }
        break;

      case 'ROOM_ERROR':
        uiManager.setView('room');
        uiManager.showUrlFeedback(payload.message || 'Room gagal diakses. Periksa kode atau koneksi.', 'error');
        break;

      case 'ROOM_LEFT':
        updateRoomUrl(null);
        uiManager.setSoloState();
        break;

      case 'YOUTUBE_TRACK_REQUESTED': {
        const videoId = youtubeVideoId(payload);
        if (!videoId) {
          uiManager.setYouTubePlayerStatus('ID video YouTube tidak valid.');
          break;
        }
        uiManager.setView(socketClient.roomId ? 'room' : 'player');
        uiManager.setYouTubePlayerVisible(false);
        uiManager.setYouTubeAutoplayBlocked(false);
        uiManager.setYouTubePlayerStatus('YouTube menyediakan metadata saja. Putar audio dari file atau direct audio URL.');
        socketClient.cloudMesh.broadcastReadiness('FAILED', payload.id || '', 'youtube');
        break;
      }

      case 'PEER_JOINED':
      case 'PEER_LEFT':
      case 'PEER_UPDATED':
      case 'PEER_STATUS_SYNC':
        if (payload.peers) {
          uiManager.renderPeerList(payload.peers);
        }
        break;

      case 'QUEUE_UPDATED':
        if (payload.queue) {
          uiManager.renderQueue(payload.queue);
        }
        break;

      case 'PLAYBACK_OPTIONS_UPDATED':
        uiManager.setPlaybackOptions(payload);
        break;

      case 'QUEUE_SYNC_ERROR':
        uiManager.showUrlFeedback(payload.message || 'Antrean belum tersinkron ke room.', 'error');
        break;

      case 'PLAYBACK_SYNC_ERROR':
        uiManager.showUrlFeedback(payload.message || 'Playback belum tersinkron ke room.', 'error');
        break;

      case 'CONTROL_REQUEST': {
        if (!socketClient?.isHost) break;
        const labels = {
          play: 'playback',
          pause: 'pause playback',
          next: 'skip to next track',
          previous: 'play previous track',
          play_queue_item: `play “${payload.details?.name || 'queued track'}”`,
          play_next: 'move a track to next',
          remove_queue: 'remove a track from queue',
          seek: 'seek playback',
          playback_options: 'change repeat or shuffle'
        };
        const actionLabel = labels[payload.action];
        if (!actionLabel || !window.confirm(`${payload.requestedBy || 'A member'} requests to ${actionLabel}. Approve?`)) break;

        switch (payload.action) {
          case 'play':
            socketClient.schedulePlay(800, audioEngine.pauseOffsetSec || 0).then(applied => {
              if (!applied) uiManager.showUrlFeedback('Putar gagal disinkronkan ke room. Coba lagi.', 'error');
            });
            break;
          case 'pause': {
            const isYouTube = !!youtubeVideoId(socketClient.cloudMesh?.lastKnownTrack);
            const offset = isYouTube ? this.youtubePlayer?.getCurrentTime() || 0 : audioEngine.getCurrentPlaybackPosition();
            if (isYouTube) this.youtubePlayer?.pause();
            else audioEngine.stopLocalPlayback();
            audioEngine.pauseOffsetSec = offset;
            uiManager.setPlayState(false);
            socketClient.pausePlayback(offset).then(applied => {
              if (!applied) uiManager.setPlayState(true);
            });
            break;
          }
          case 'next': uiManager.goToNextTrack(); break;
          case 'previous': socketClient.prevTrack(); break;
          case 'play_queue_item': socketClient.playQueueItem(payload.details?.queueId, true); break;
          case 'play_next': socketClient.playNext(payload.details?.queueId); break;
          case 'remove_queue': socketClient.removeFromQueue(payload.details?.queueId); break;
          case 'seek':
            if (youtubeVideoId(socketClient.cloudMesh?.lastKnownTrack)) socketClient.seekPlayback(payload.details?.position || 0);
            else socketClient.schedulePlay(800, payload.details?.position || 0);
            break;
          case 'playback_options':
            socketClient.updatePlaybackOptions(payload.details || {}).catch(() => {
              uiManager.showUrlFeedback('Mode pemutaran gagal disinkronkan. Coba lagi.', 'error');
            });
            break;
        }
        break;
      }

      case 'CONTROL_REQUEST_FAILED':
        uiManager.showUrlFeedback('Permintaan putar gagal terkirim. Coba lagi.', 'error');
        break;

      case 'TRACK_METADATA':
      case 'TRACK_LOADED':
        if (payload?.sourceType === 'youtube' && !payload.sourceId) {
          const embeddedId = payload.id?.startsWith('yt_') ? payload.id.slice(3) : '';
          if (/^[A-Za-z0-9_-]{11}$/.test(embeddedId)) payload.sourceId = embeddedId;
        }
        uiManager.setYouTubePlayerVisible(!!youtubeVideoId(payload));
        if (payload.isSynthetic) {
          audioEngine.generateSyntheticTrack();
          uiManager.updateTrackUI(payload.name || 'Neon Groove Synthwave', 20, payload.thumbnail || '');
        } else {
          if (this.socketClient?.cloudMesh) {
            this.socketClient.cloudMesh.lastKnownTrack = payload;
            if (!youtubeVideoId(payload)) this.socketClient.cloudMesh.loadTrackBuffer(payload);
          }
          uiManager.updateTrackUI(payload.name || 'Pilih trek lagu', payload.duration || 0, payload.thumbnail || '');
          if (payload.name && audioEngine.currentTrackName && audioEngine.currentTrackName !== payload.name) {
            audioEngine.stopLocalPlayback();
            audioEngine.audioBuffer = null;
            audioEngine.currentTrackName = payload.name;
          }
        }
        uiManager.renderQueue(uiManager.cachedQueue);
        break;

      case 'SYNTHETIC_TRACK_REQUESTED':
        uiManager.setYouTubePlayerVisible(false);
        audioEngine.generateSyntheticTrack();
        uiManager.updateTrackUI(payload.name || 'Neon Groove Synthwave', 20, payload.thumbnail || '');
        uiManager.renderQueue(uiManager.cachedQueue);
        break;

      case 'AUDIO_TRANSFER_PROGRESS':
        if (payload.status) {
          uiManager.setTrackLoading(payload.status);
        }
        break;

      case 'BINARY_AUDIO_RECEIVED':
        try {
          const rawBuffer = payload?.arrayBuffer || payload;
          const trackTitle = payload?.trackName || payload?.name || 'Shared Track';
          
          if (this.socketClient && this.socketClient.cloudMesh) {
            this.socketClient.cloudMesh.localAudioBufferCache.set(trackTitle, rawBuffer);
            if (payload?.trackId) {
              this.socketClient.cloudMesh.localAudioBufferCache.set(payload.trackId, rawBuffer);
            }
          }

          const currentTrack = this.socketClient?.cloudMesh?.lastKnownTrack;
          const hasTrackIds = currentTrack?.id && payload?.trackId;
          const isCurrent = !!currentTrack && (hasTrackIds
            ? currentTrack.id === payload.trackId
            : currentTrack.name === trackTitle);

          if (isCurrent) {
            const buffer = await decodeRoomAudio(audioEngine, this.socketClient.cloudMesh, { ...payload, arrayBuffer: rawBuffer, trackName: trackTitle });
            uiManager.updateTrackUI(trackTitle, buffer.duration, currentTrack?.thumbnail || '');
            uiManager.renderQueue(uiManager.cachedQueue);
            uiManager.clearTrackLoading();

            if (audioEngine.pendingScheduledPlay) {
              const { serverTargetTime, startOffsetSec } = audioEngine.pendingScheduledPlay;
              audioEngine.pendingScheduledPlay = null;
              audioEngine.schedulePlayAtServerTime(serverTargetTime, startOffsetSec);
              uiManager.setPlayState(true);
            } else if (this.socketClient?.cloudMesh && !this.socketClient.cloudMesh.isPaused && this.socketClient.cloudMesh.lastKnownState !== 'PAUSED') {
              const serverTargetTime = typeof this.socketClient.cloudMesh.lastKnownState === 'number' ? this.socketClient.cloudMesh.lastKnownState : (Date.now() + 200);
              audioEngine.schedulePlayAtServerTime(serverTargetTime, 0);
              uiManager.setPlayState(true);
            }
          }
        } catch (err) {
          console.error('Failed to decode received audio stream:', err);
        }
        break;

      case 'SCHEDULED_PLAY':
      case 'PLAYBACK_SCHEDULED':
        {
          const track = payload.track || socketClient?.cloudMesh?.lastKnownTrack;
          if (track && youtubeVideoId(track)) {
            socketClient.cloudMesh.lastKnownTrack = track;
            uiManager.setView(socketClient.roomId ? 'room' : 'player');
            uiManager.setYouTubePlayerVisible(false);
            uiManager.updateTrackUI(track.name || 'YouTube video', track.duration || 0, track.thumbnail || '');
            uiManager.renderQueue(uiManager.cachedQueue);
            uiManager.setYouTubePlayerStatus('YouTube menyediakan metadata saja. Pilih audio source yang didukung untuk room.');
            socketClient.cloudMesh.broadcastReadiness('FAILED', track.id || '', 'youtube');
            break;
          }
        }
        if (payload.track) {
          if (this.socketClient?.cloudMesh) {
            this.socketClient.cloudMesh.lastKnownTrack = payload.track;
          }
          uiManager.updateTrackUI(payload.track.name || 'Shared Track', payload.track.duration || 0, payload.track.thumbnail || '');
          if (payload.track.duration) {
            audioEngine.currentTrackDuration = payload.track.duration;
          }
          uiManager.renderQueue(uiManager.cachedQueue);
          
          const hasActiveTrackIds = audioEngine.currentTrackId && payload.track.id;
          const isTrackDifferent = !audioEngine.audioBuffer || (hasActiveTrackIds
            ? audioEngine.currentTrackId !== payload.track.id
            : (payload.track.name && audioEngine.currentTrackName !== payload.track.name));
          if (isTrackDifferent) {
            // STOP previous song immediately so old track doesn't keep playing!
            audioEngine.stopLocalPlayback();
            audioEngine.audioBuffer = null;
            audioEngine.currentTrackName = payload.track.name;
            audioEngine.currentServerTargetTime = null;
            audioEngine.pendingScheduledPlay = {
              serverTargetTime: payload.targetServerTime || payload.scheduledServerTime,
              startOffsetSec: payload.startOffsetSec || 0
            };

            if (payload.track.isSynthetic) {
              audioEngine.generateSyntheticTrack();
              audioEngine.schedulePlayAtServerTime(payload.targetServerTime || payload.scheduledServerTime, payload.startOffsetSec || 0);
              uiManager.setPlayState(true);
            } else if (this.socketClient?.cloudMesh) {
              await this.socketClient.cloudMesh.loadTrackBuffer(payload.track);
            }
            return;
          }
        }
        audioEngine.schedulePlayAtServerTime(
          payload.targetServerTime || payload.scheduledServerTime,
          payload.startOffsetSec || 0
        );
        uiManager.setPlayState(true);
        this.requestWakeLock();
        break;

      case 'PAUSED':
      case 'PLAYBACK_PAUSED':
        if (youtubeVideoId(socketClient?.cloudMesh?.lastKnownTrack)) {
          audioEngine.stopLocalPlayback();
          uiManager.setPlayState(false);
          break;
        }
        audioEngine.stopLocalPlayback();
        audioEngine.pauseOffsetSec = payload.currentOffsetSec || 0;
        uiManager.setPlayState(false);
        break;

      case 'REMOTE_DEVICE_UPDATED':
        if (payload.role) {
          uiManager.selectSpatialChannel(payload.role, false);
        }
        if (payload.volume !== undefined) {
          audioEngine.setVolume(payload.volume);
          if (uiManager.elements.volumeSlider) {
            uiManager.elements.volumeSlider.value = payload.volume;
          }
        }
        break;

      default:
        break;
    }
    this.notifyStateChange();
  }
}

export function startApp() {
  const app = new App();
  app.init();
  window.__ryncApp = app;

  // Register Service Worker for PWA Android installation & offline cache
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('ServiceWorker registration error:', err);
      });
    });
  }
  return app;
}
