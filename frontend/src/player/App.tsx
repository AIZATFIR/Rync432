import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowDown, ArrowRight, ArrowUp, AudioLines, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Disc3, Expand, Headphones,
  Heart, Home, Library, ListMusic, LoaderCircle, Moon, MoreHorizontal, Music2, Pause, Play, Plus, Radio,
  Repeat, Search, Settings2, Share2, Shuffle, Sun, Trash2, Upload, UsersRound, Volume2, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { bootLegacyApp, getLegacyApp, type LegacyApp, type LegacyTrack } from '@/lib/legacy';
import { createPlayerSnapshotStore, getPlayerController } from '@/lib/playerSnapshot';
import { HOME_DISCOVERY_GENRES, buildHomeRecommendations, hasHomeTasteSignals, type HomeDiscoveryGenre } from '@/lib/homeDiscovery';
import { shouldShowLibraryStartPrompt } from '@/lib/homeEmptyState';
import { getPlaylistArtwork } from '@/lib/playlistArtwork';
import { getPeerReadinessForTrack } from '@/lib/roomReadiness';
import { getAudioImportFeedback } from '@/lib/audioImportFeedback';
import { getRoomPlaybackFeedback } from '@/lib/playbackFeedback';
import { buildRoomInviteUrl } from '@/lib/roomInvite';
import { buildPlaylistCandidates } from '@/lib/playlistCandidates';
import { resolveLibraryScreen } from '@/lib/libraryScreen';
import { resolveLibraryEmptyState } from '@/lib/libraryEmptyState';
import { buildUnifiedSearchResults } from '@/lib/unifiedSearch';
import { getTrackCapability, type TrackCapability } from '@/lib/sourceCapability';
import { mapLandingChart } from '@/lib/landingChart';

const CONSENT_KEY = 'rync_privacy_consent';
const RECENT_SEARCHES_KEY = 'rync_recent_searches';
const CONSENT_VERSION = '2026-11-12';
type Screen = 'landing' | 'player';
type Tab = 'home' | 'search' | 'library' | 'room' | 'queue';
type Track = LegacyTrack & { capability?: TrackCapability; searchOrigin?: 'library' | 'discovery' };

function hasConsent() {
  try { const record = JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null'); return record?.version === CONSENT_VERSION && Number.isFinite(record.acceptedAt); }
  catch { return false; }
}
function saveConsent() {
  try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ version: CONSENT_VERSION, acceptedAt: Date.now() })); return true; }
  catch { return false; }
}
function readRecentSearches(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || '[]');
    return Array.isArray(stored) ? stored.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).slice(0, 6) : [];
  } catch { return []; }
}
function statusLabel(status = '') { return status.toLowerCase().replaceAll('_', ' ').replace(/^./, char => char.toUpperCase()); }
function durationLabel(seconds = 0) { return !seconds || !Number.isFinite(seconds) ? '—:—' : `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`; }
function sourceLabel(source?: string) { return source === 'local-file' ? 'Local file' : source === 'direct-url' ? 'Audio URL' : source === 'youtube' ? 'YouTube' : 'Audio'; }
function isPlayableTrack(track?: Track | null) { if (!track) return false; const capability = track.capability || getTrackCapability(track); return capability === 'solo' || capability === 'room-audio'; }
function Artwork({ track, className = '' }: { track?: Track | null; className?: string }) {
  return track?.thumbnail ? <img className={`artwork ${className}`} src={track.thumbnail} alt="" loading="lazy" /> : <div className={`artwork artwork-fallback ${className}`} aria-hidden="true"><AudioLines size={25} strokeWidth={1.3} /></div>;
}

export function App() {
  const [screen, setScreen] = useState<Screen>('landing');
  const [tab, setTab] = useState<Tab>('home');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => localStorage.getItem('rync_theme') === 'light' ? 'light' : 'dark');
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [booting, setBooting] = useState(false);
  const [bootError, setBootError] = useState('');
  const [actionFeedback, setActionFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [runtime, setRuntime] = useState<LegacyApp | null>(null);
  const playerController = useMemo(() => runtime ? getPlayerController(runtime) : null, [runtime]);
  const [favorites, setFavorites] = useState<Track[]>([]);
  const [history, setHistory] = useState<Track[]>([]);
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Array<{ id: string; name: string; tracks?: Track[] }>>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [playlistDialogOpen, setPlaylistDialogOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [renamePlaylistDialogOpen, setRenamePlaylistDialogOpen] = useState(false);
  const [renamePlaylistName, setRenamePlaylistName] = useState('');
  const [deletePlaylistDialogOpen, setDeletePlaylistDialogOpen] = useState(false);
  const [libraryMessage, setLibraryMessage] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [homeChart, setHomeChart] = useState<Track[]>([]);
  const [landingChart, setLandingChart] = useState<Track[]>([]);
  const [landingChartState, setLandingChartState] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading');
  const [homeGenre, setHomeGenre] = useState<HomeDiscoveryGenre>('for-you');
  const [homeChartState, setHomeChartState] = useState<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle');
  const [homeChartError, setHomeChartError] = useState('');
  const [query, setQuery] = useState('');
  const [recentQueries, setRecentQueries] = useState<string[]>(readRecentSearches);
  const [searchState, setSearchState] = useState<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle');
  const [searchError, setSearchError] = useState('');
  const [directUrl, setDirectUrl] = useState('');
  const [directError, setDirectError] = useState('');
  const [busyTrack, setBusyTrack] = useState('');
  const [libraryFilter, setLibraryFilter] = useState<'all' | 'liked' | 'files' | 'playlists'>('all');
  const [roomInput, setRoomInput] = useState('');
  const [roomMessage, setRoomMessage] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteUrl, setInviteUrl] = useState('');
  const [inviteCopyError, setInviteCopyError] = useState('');
  const [queueOpen, setQueueOpen] = useState(false);
  const [queueUndoAvailable, setQueueUndoAvailable] = useState(false);
  const [queueUndoMessage, setQueueUndoMessage] = useState('');
  const [queueActionToast, setQueueActionToast] = useState('');
  const [pendingQueueActions, setPendingQueueActions] = useState<string[]>([]);
  const [pendingQueueAdds, setPendingQueueAdds] = useState<string[]>([]);
  const [pendingQueueMoves, setPendingQueueMoves] = useState<string[]>([]);
  const queueUndoTimer = useRef<number | null>(null);
  const queueActionTimer = useRef<number | null>(null);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [snapshotStore] = useState(createPlayerSnapshotStore);
  const snapshot = useSyncExternalStore(snapshotStore.subscribe, snapshotStore.getSnapshot, snapshotStore.getSnapshot);
  const fileInput = useRef<HTMLInputElement>(null);
  const landingChartRequest = useRef<Promise<Track[]> | null>(null);
  const searchAbort = useRef<AbortController | null>(null);
  const searchRequest = useRef(0);
  const searchRunRef = useRef<(value?: string) => Promise<void>>(() => Promise.resolve());

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { localStorage.setItem('rync_theme', theme); }, [theme]);
  useEffect(() => {
    if (!actionFeedback) return;
    const timer = window.setTimeout(() => setActionFeedback(null), 6000);
    return () => window.clearTimeout(timer);
  }, [actionFeedback]);
  const hydrateLibrary = useCallback(async (app = runtime) => {
    if (!app) return;
    const { favorites: liked, recent, files, playlists: lists } = await getPlayerController(app).getLibrarySnapshot();
    setFavorites(liked as Track[]); setHistory(recent as Track[]); setLocalTracks(files as Track[]);
    setPlaylists(lists as Array<{ id: string; name: string; tracks?: Track[] }>);
  }, [runtime]);
  const refreshSnapshot = useCallback(() => {
    const app = getLegacyApp(); if (!app) return;
    const nextSnapshot = getPlayerController(app).getSnapshot();
    snapshotStore.publish(nextSnapshot);
    if (nextSnapshot.roomId) setRoomInput(nextSnapshot.roomId);
  }, [snapshotStore]);
  const activatePlayer = useCallback(async () => {
    if (!hasConsent()) { setConsentOpen(true); return; }
    setScreen('player');
    setBooting(true); setBootError('');
    try { const app = await bootLegacyApp(); setRuntime(app); await hydrateLibrary(app); refreshSnapshot(); }
    catch (error) { setBootError(error instanceof Error ? error.message : 'Gagal memuat pemutar.'); }
    finally { setBooting(false); }
  }, [hydrateLibrary, refreshSnapshot]);
  const acceptConsent = async () => {
    if (!consentAccepted) return;
    if (!saveConsent()) { setBootError('Penyimpanan browser tidak tersedia. Aktifkan penyimpanan lalu coba lagi.'); return; }
    setConsentOpen(false); setScreen('player'); setBooting(true); setBootError('');
    try { const app = await bootLegacyApp(); setRuntime(app); await hydrateLibrary(app); refreshSnapshot(); }
    catch (error) { setBootError(error instanceof Error ? error.message : 'Gagal memuat pemutar.'); }
    finally { setBooting(false); }
  };
  useEffect(() => {
    if (!runtime) return;
    const unsubscribe = playerController?.subscribe(change => {
      refreshSnapshot();
      if (change === 'library') void hydrateLibrary(runtime);
    });
    const timer = snapshot.playing ? window.setInterval(refreshSnapshot, 500) : null;
    return () => { unsubscribe?.(); if (timer) clearInterval(timer); };
  }, [runtime, playerController, refreshSnapshot, hydrateLibrary, snapshot.playing]);
  const loadHomeChart = useCallback(async (app: LegacyApp, refresh = false, signal?: AbortSignal) => {
    setHomeChartState('loading');
    setHomeChartError('');
    if (!refresh && landingChartRequest.current) {
      try {
        const tracks = await landingChartRequest.current;
        if (signal?.aborted) return;
        setHomeChart(tracks);
        setHomeChartState(tracks.length ? 'ready' : 'empty');
        return;
      } catch {
        if (signal?.aborted) return;
      }
    }
    try {
      const tracks = await getPlayerController(app).fetchHomeChart({ refresh, signal });
      if (signal?.aborted) return;
      setHomeChart(tracks.map(track => ({ ...track, capability: 'metadata-only' as const })));
      setHomeChartState(tracks.length ? 'ready' : 'empty');
    } catch (error) {
      if (signal?.aborted) return;
      setHomeChartError(String((error as Error & { code?: string })?.code || (error instanceof Error ? error.message : 'CHART_UNAVAILABLE')));
      setHomeChartState('error');
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLandingChartState('loading');
    const request = fetch('/api/yt-chart?region=ID', { signal: controller.signal, headers: { Accept: 'application/json' } })
      .then(async response => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof payload.error === 'string' ? payload.error : 'CHART_UNAVAILABLE');
        return mapLandingChart(payload) as Track[];
      });
    landingChartRequest.current = request;
    request.then(tracks => {
        if (controller.signal.aborted) return;
        setLandingChart(tracks);
        setLandingChartState(tracks.length ? 'ready' : 'empty');
      })
      .catch(() => {
        if (!controller.signal.aborted) setLandingChartState('error');
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!runtime) return;
    const controller = new AbortController();
    void loadHomeChart(runtime, false, controller.signal);
    return () => controller.abort();
  }, [runtime, loadHomeChart]);
  useEffect(() => {
    if (!runtime || !window.location.search.includes('room=')) return;
    const code = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase();
    if (code && /^[A-Z0-9]{4}$/.test(code) && playerController && !playerController.getSnapshot().roomId) void playerController.joinRoom(code).then(() => { setTab('room'); refreshSnapshot(); });
  }, [screen, runtime, refreshSnapshot]);

  const currentTrack = snapshot.track;
  const isFavorite = Boolean(currentTrack && favorites.some(track => track.id === currentTrack.id));
  const recentTracks = useMemo(() => history.filter(track => track?.name).slice(0, 12), [history]);
  const recentLibraryTracks = useMemo(() => {
    const localIds = new Set(localTracks.map(track => track.sourceId || track.id));
    return recentTracks.filter(track => !localIds.has(track.sourceId || track.id));
  }, [recentTracks, localTracks]);
  const featuredTrack = recentTracks[0] || favorites[0] || localTracks[0] || null;
  const featuredTrackId = featuredTrack?.sourceId || featuredTrack?.id;
  const recentIds = new Set(recentTracks.map(track => track.sourceId || track.id));
  const recentShelfTracks = recentTracks.slice(1);
  const likedShelfTracks = favorites.filter(track => (track.sourceId || track.id) !== featuredTrackId && !recentIds.has(track.sourceId || track.id));
  const localShelfTracks = localTracks.filter(track => (track.sourceId || track.id) !== featuredTrackId && !recentIds.has(track.sourceId || track.id) && !favorites.some(liked => (liked.sourceId || liked.id) === (track.sourceId || track.id)));
  const hasTasteSignals = hasHomeTasteSignals(favorites, recentTracks);
  const homeRecommendations = useMemo(
    () => buildHomeRecommendations(homeChart, favorites, recentTracks, homeGenre),
    [homeChart, favorites, recentTracks, homeGenre],
  );
  const homeDiscoveryHeading = homeGenre === 'for-you'
    ? hasTasteSignals ? 'Picked for you' : 'Popular right now'
    : homeGenre === 'trending' ? 'Popular right now' : `${HOME_DISCOVERY_GENRES.find(genre => genre.id === homeGenre)?.label || 'Music'} in Indonesia`;
  const homeDiscoveryContext = homeGenre === 'for-you' && hasTasteSignals
    ? 'Based on your likes and listening history'
      : homeGenre === 'for-you' || homeGenre === 'trending'
      ? 'Trending videos in YouTube’s Music category · Indonesia'
      : 'Official Indonesia chart · grouped by song and channel cues';
  const navigate = (next: Tab) => {
    if (next === 'library') setSelectedPlaylistId(null);
    setTab(next); setQueueOpen(false); playerController?.navigate(next === 'queue' ? 'home' : next);
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  const runSearch = async (value = query) => {
    const text = value.trim(); searchAbort.current?.abort();
    if (!text) { setSearchState('idle'); setResults([]); return; }
    const requestId = ++searchRequest.current; const controller = new AbortController(); searchAbort.current = controller;
    const nextRecentQueries = [text, ...recentQueries.filter(item => item.toLocaleLowerCase() !== text.toLocaleLowerCase())].slice(0, 6);
    setRecentQueries(nextRecentQueries);
    try { localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(nextRecentQueries)); } catch {}
    const librarySources = [favorites, history, localTracks, playlists.flatMap(playlist => playlist.tracks || [])];
    const libraryResults = buildUnifiedSearchResults(text, librarySources, []) as Track[];
    setResults(libraryResults);
    setSearchState('loading'); setSearchError('');
    try {
      const app = runtime || await bootLegacyApp(); setRuntime(app);
      const found = await getPlayerController(app).search(text, controller.signal);
      if (requestId !== searchRequest.current) return;
      const normalized = buildUnifiedSearchResults(text, librarySources, found) as Track[];
      setResults(normalized); setSearchState(normalized.length ? 'ready' : 'empty');
    } catch (error) {
      if (controller.signal.aborted || requestId !== searchRequest.current) return;
      setSearchError(error instanceof Error && error.message !== 'Failed to fetch' ? error.message : 'Pencarian sedang tidak tersedia.');
      setSearchState(libraryResults.length ? 'ready' : 'error');
    }
  };
  const clearRecentQueries = () => { setRecentQueries([]); try { localStorage.removeItem(RECENT_SEARCHES_KEY); } catch {} };
  searchRunRef.current = runSearch;
  useEffect(() => {
    searchAbort.current?.abort();
    searchRequest.current += 1;
    if (tab !== 'search') return;
    setResults([]);
    setSearchState(query.trim() ? 'loading' : 'idle');
    const timer = window.setTimeout(() => { void searchRunRef.current(query); }, 300);
    return () => { clearTimeout(timer); searchAbort.current?.abort(); };
  }, [query, tab]);
  const playTrack = async (track: Track) => {
    if (!runtime || !isPlayableTrack(track)) return;
    if (snapshot.roomId && track.sourceType === 'local-file') {
      setActionFeedback({ kind: 'error', message: snapshot.isHost ? 'Share this local file to the room with Add audio before starting it.' : 'Ask the room host to share this device-only file.' });
      return;
    }
    setBusyTrack(track.id);
    try { await playerController?.play(track); await hydrateLibrary(runtime); refreshSnapshot(); }
    catch (error) { setActionFeedback({ kind: 'error', message: error instanceof Error ? error.message : 'This track could not be played.' }); }
    finally { setBusyTrack(''); }
  };
  const playQueueTrack = async (track: Track) => {
    if (!runtime || !playerController) return;
    try {
      if (snapshot.roomId) {
        const queueId = track.queueItemId || track.id;
        if (!snapshot.isHost) {
          const accepted = playerController.requestRoomControl('play_queue_item', { queueId, name: track.name });
          setActionFeedback(getRoomPlaybackFeedback(accepted ? 'requested' : 'request-rejected', track.name));
        } else {
          const started = await playerController.playRoomQueueItem(queueId);
          if (!started) setActionFeedback(getRoomPlaybackFeedback('not-ready', track.name));
          else setActionFeedback(getRoomPlaybackFeedback('started', track.name));
        }
        refreshSnapshot();
        return;
      }
      await playTrack(track);
    } catch (error) {
      setActionFeedback({ kind: 'error', message: error instanceof Error ? error.message : 'Room playback could not start.' });
    }
  };
  const toggleFavorite = async (track: Track) => {
    if (!runtime) return;
    try {
      if (favorites.some(item => item.id === track.id)) await playerController?.removeFavorite(track.id);
      else await playerController?.addFavorite(track);
      await hydrateLibrary(runtime);
    } catch (error) {
      setActionFeedback({ kind: 'error', message: error instanceof Error ? error.message : 'Your library could not be updated.' });
    }
  };
  const addDirectAudio = async (event: React.FormEvent) => {
    event.preventDefault(); if (!runtime || !directUrl.trim()) return;
    setDirectError(''); setBusyTrack('direct-url');
    try {
      const resolved = await getPlayerController(runtime).resolveAudioSource(directUrl.trim()) as Record<string, unknown>;
      const track = { id: String(resolved.trackId || `audio_${Date.now()}`), name: String(resolved.title || 'Audio URL'), artist: String(resolved.artist || 'Unknown artist'),
        duration: Number(resolved.duration) || 0, thumbnail: String(resolved.thumbnailUrl || ''), audioUrl: String(resolved.playableUrl || resolved.streamUrl || ''), sourceType: 'direct-url', capability: 'room-audio' as const } satisfies Track;
      await getPlayerController(runtime).playResolvedAudio(track); setDirectUrl(''); setTab('home'); await hydrateLibrary(runtime); refreshSnapshot();
    } catch (error) { setDirectError(error instanceof Error ? error.message : 'URL ini tidak dapat diputar sebagai audio.'); }
    finally { setBusyTrack(''); }
  };
  const uploadFiles = async (files: File[]) => {
    if (!files.length || !runtime) return;
    setActionFeedback(null);
    try {
      const outcomes = await getPlayerController(runtime).importAudioFiles(files);
      await hydrateLibrary(runtime);
      refreshSnapshot();
      setActionFeedback(getAudioImportFeedback(outcomes));
    } catch (error) {
      setActionFeedback({ kind: 'error', message: error instanceof Error ? error.message : 'Audio files could not be added.' });
    }
  };
  const createRoom = async () => {
    if (!runtime) return; setRoomMessage('Creating room…');
    try { await playerController?.createRoom(); setTab('room'); refreshSnapshot(); }
    catch (error) { setRoomMessage(error instanceof Error ? error.message : 'Room gagal dibuat.'); }
  };
  const joinRoom = async (event: React.FormEvent) => {
    event.preventDefault(); if (!runtime) return;
    const code = roomInput.trim().toUpperCase(); if (!/^[A-Z0-9]{4}$/.test(code)) { setRoomMessage('Kode room harus 4 karakter.'); return; }
    setRoomMessage('Connecting to room…');
    try { await playerController?.joinRoom(code); setTab('room'); setRoomMessage(''); refreshSnapshot(); }
    catch (error) { setRoomMessage(error instanceof Error ? error.message : 'Room tidak bisa dibuka.'); }
  };
  const togglePlay = () => { playerController?.togglePlayback(); window.setTimeout(refreshSnapshot, 80); };
  const setVolume = (value: number) => { playerController?.setVolume(value); refreshSnapshot(); };
  const cycleRepeat = () => {
    const next = snapshot.repeatMode === 'off' ? 'all' : snapshot.repeatMode === 'all' ? 'one' : 'off';
    playerController?.setPlaybackOptions({ repeatMode: next });
    refreshSnapshot();
  };
  const toggleShuffle = () => {
    playerController?.setPlaybackOptions({ shuffle: !snapshot.shuffle });
    refreshSnapshot();
  };
  const seek = (value: number) => playerController?.seek(value);
  const previousTrack = async () => {
    if (!runtime) return;
    try {
      const result = await playerController?.previous();
      if (result === false) setActionFeedback({ kind: 'error', message: 'The previous track is not ready on the host yet.' });
      refreshSnapshot();
    } catch (error) {
      setActionFeedback({ kind: 'error', message: error instanceof Error ? error.message : 'The previous track could not be played.' });
    }
  };
  const nextTrack = async () => {
    if (!runtime) return;
    try {
      const result = await playerController?.next();
      if (result === false) setActionFeedback({ kind: 'error', message: 'The next track is not ready on the host yet.' });
      refreshSnapshot();
    } catch (error) {
      setActionFeedback({ kind: 'error', message: error instanceof Error ? error.message : 'The next track could not be played.' });
    }
  };
  const removeQueueTrack = async (track: Track) => {
    if (!runtime || !playerController) return;
    const key = track.queueItemId || track.id;
    setPendingQueueActions(items => items.includes(key) ? items : [...items, key]);
    setQueueActionToast(`Removing ${track.name}…`);
    try {
      const removed = await playerController.removeQueueItem(key);
      if (!removed) throw new Error('Queue item could not be removed.');
      setQueueUndoAvailable(true);
      setQueueUndoMessage(`${track.name} removed from queue.`);
      if (queueUndoTimer.current) window.clearTimeout(queueUndoTimer.current);
      queueUndoTimer.current = window.setTimeout(() => { setQueueUndoAvailable(false); setQueueUndoMessage(''); }, 8000);
      setQueueActionToast(`${track.name} removed from queue`);
    } catch (error) {
      setQueueActionToast(error instanceof Error ? error.message : 'Queue item could not be removed.');
    } finally {
      setPendingQueueActions(items => items.filter(item => item !== key));
      if (queueActionTimer.current) window.clearTimeout(queueActionTimer.current);
      queueActionTimer.current = window.setTimeout(() => setQueueActionToast(''), 3200);
    }
    refreshSnapshot();
  };
  const moveQueueTrack = async (track: Track, direction: number) => {
    if (!runtime || !playerController) return;
    const key = track.queueItemId || track.id;
    setPendingQueueMoves([key]);
    setQueueActionToast('Saving queue order…');
    try {
      const saved = await playerController.moveQueueItem(key, direction);
      setQueueActionToast(saved ? 'Queue order saved' : 'Queue changed elsewhere. Latest order restored.');
    } catch (error) {
      setQueueActionToast(error instanceof Error ? error.message : 'Queue order could not be saved.');
    } finally {
      setPendingQueueMoves([]);
      if (queueActionTimer.current) window.clearTimeout(queueActionTimer.current);
      queueActionTimer.current = window.setTimeout(() => setQueueActionToast(''), 3000);
      refreshSnapshot();
    }
  };
  const enqueueTrack = async (track: Track) => {
    if (!runtime || !playerController || !isPlayableTrack(track)) return;
    if (snapshot.roomId && track.sourceType === 'local-file') {
      setQueueActionToast('Use Add audio in the room to share a local file.');
      return;
    }
    let pendingId = track.queueItemId || track.id;
    setPendingQueueAdds(items => items.includes(pendingId) ? items : [...items, pendingId]);
    try {
      if (snapshot.roomId) {
        if (track.sourceType === 'local-file' && !snapshot.isHost) throw new Error('Only the room host can share a local file.');
        const accepted = await playerController.addToRoomQueue(track);
        if (accepted === false) throw new Error('The room did not accept this track.');
        const queueItemId = track.queueItemId || track.id;
        setPendingQueueAdds(items => [...items.filter(item => item !== pendingId), queueItemId]);
        pendingId = queueItemId;
        setQueueActionToast(`Syncing ${track.name}…`);
        void playerController.waitForQueueAcknowledgement(queueItemId).then(acknowledged => {
          setPendingQueueAdds(items => items.filter(item => item !== queueItemId));
          setQueueActionToast(acknowledged ? `${track.name} added to queue` : `${track.name} is saved here but the room didn't confirm it`);
          if (queueActionTimer.current) window.clearTimeout(queueActionTimer.current);
          queueActionTimer.current = window.setTimeout(() => setQueueActionToast(''), acknowledged ? 2400 : 4200);
          refreshSnapshot();
        }).catch(() => {
          setPendingQueueAdds(items => items.filter(item => item !== queueItemId));
          setQueueActionToast(`Room could not confirm ${track.name}`);
          if (queueActionTimer.current) window.clearTimeout(queueActionTimer.current);
          queueActionTimer.current = window.setTimeout(() => setQueueActionToast(''), 4200);
        });
        refreshSnapshot();
        return;
      } else playerController.addToSoloQueue(track);
      refreshSnapshot();
      setQueueActionToast(`${track.name} added to queue`);
      if (queueActionTimer.current) window.clearTimeout(queueActionTimer.current);
      queueActionTimer.current = window.setTimeout(() => setQueueActionToast(''), 2400);
    } catch (error) {
      setPendingQueueAdds(items => items.filter(item => item !== pendingId));
      setQueueActionToast(error instanceof Error ? error.message : 'Track could not be added to queue.');
      if (queueActionTimer.current) window.clearTimeout(queueActionTimer.current);
      queueActionTimer.current = window.setTimeout(() => setQueueActionToast(''), 3200);
    }
  };
  const clearUpcomingQueue = async () => {
    if (!runtime || !playerController) return;
    try {
      await playerController.clearUpcomingQueue();
      if (playerController.hasQueueUndo()) {
        setQueueUndoAvailable(true);
        setQueueUndoMessage('Upcoming tracks removed.');
        if (queueUndoTimer.current) window.clearTimeout(queueUndoTimer.current);
        queueUndoTimer.current = window.setTimeout(() => { setQueueUndoAvailable(false); setQueueUndoMessage(''); }, 8000);
      }
      refreshSnapshot();
    } catch (error) { setQueueUndoMessage(error instanceof Error ? error.message : 'Queue could not be cleared.'); }
  };
  const restoreQueueUndo = async () => {
    if (!runtime || !playerController || !queueUndoAvailable) return;
    try {
      await playerController.restoreQueueUndo();
      if (queueUndoTimer.current) window.clearTimeout(queueUndoTimer.current);
      queueUndoTimer.current = null;
      setQueueUndoAvailable(false);
      setQueueUndoMessage('Queue restored.');
      refreshSnapshot();
    } catch (error) { setQueueUndoMessage(error instanceof Error ? error.message : 'Queue could not be restored.'); }
  };
  const addTrackToPlaylist = async (playlistId: string, track: Track) => {
    if (!runtime) return;
    try {
      await playerController?.addTrackToPlaylist(playlistId, track);
      await hydrateLibrary(runtime);
      setActionFeedback({ kind: 'success', message: `${track.name} added to playlist.` });
    } catch (error) {
      setActionFeedback({ kind: 'error', message: error instanceof Error ? error.message : 'Track could not be added to the playlist.' });
    }
  };
  const removeTrackFromPlaylist = async (playlistId: string, trackId: string) => {
    if (!runtime) return;
    try {
      await playerController?.removeTrackFromPlaylist(playlistId, trackId);
      await hydrateLibrary(runtime);
      setActionFeedback({ kind: 'success', message: 'Track removed from playlist.' });
    } catch (error) {
      setActionFeedback({ kind: 'error', message: error instanceof Error ? error.message : 'Track could not be removed from the playlist.' });
    }
  };
  const playPlaylist = async (playlist: { id: string; name: string; tracks?: Track[] }) => {
    if (!runtime || !playlist.tracks?.length) return;
    await playerController?.playPlaylist(playlist);
    refreshSnapshot();
  };
  const createPlaylist = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!runtime || !newPlaylistName.trim()) return;
    try {
      await playerController?.createPlaylist(newPlaylistName.trim());
      await hydrateLibrary(runtime);
      setNewPlaylistName('');
      setPlaylistDialogOpen(false);
      setLibraryFilter('playlists');
      setLibraryMessage('');
    } catch (error) { setLibraryMessage(error instanceof Error ? error.message : 'Playlist could not be saved.'); }
  };
  const { selectedPlaylist, showOverview: showLibraryOverview } = resolveLibraryScreen(selectedPlaylistId, playlists);
  const libraryEmptyState = resolveLibraryEmptyState(libraryFilter, { favorites: favorites.length, files: localTracks.length, recent: recentLibraryTracks.length, playlists: playlists.length });
  const playlistCandidates = buildPlaylistCandidates(
    [favorites, history, localTracks],
    selectedPlaylist?.tracks || [],
  ).filter(isPlayableTrack);
  const beginRenamePlaylist = () => {
    if (!selectedPlaylist) return;
    setRenamePlaylistName(selectedPlaylist.name);
    setRenamePlaylistDialogOpen(true);
  };
  const savePlaylistName = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!runtime || !selectedPlaylist || !renamePlaylistName.trim()) return;
    try {
      await playerController?.renamePlaylist(selectedPlaylist.id, renamePlaylistName.trim());
      await hydrateLibrary(runtime);
      setRenamePlaylistDialogOpen(false);
      setLibraryMessage('');
    } catch (error) { setLibraryMessage(error instanceof Error ? error.message : 'Playlist name could not be updated.'); }
  };
  const deleteSelectedPlaylist = async () => {
    if (!runtime || !selectedPlaylist) return;
    try {
      await playerController?.deletePlaylist(selectedPlaylist.id);
      await hydrateLibrary(runtime);
      setSelectedPlaylistId(null);
      setDeletePlaylistDialogOpen(false);
      setLibraryFilter('playlists');
      setLibraryMessage('');
    } catch (error) { setLibraryMessage(error instanceof Error ? error.message : 'Playlist could not be deleted.'); }
  };
  const openInvite = async () => {
    if (!snapshot.roomId) return;
    const url = buildRoomInviteUrl(window.location.href, snapshot.roomId);
    setInviteUrl(url);
    setInviteCopyError('');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(url);
      setActionFeedback({ kind: 'success', message: 'Invite link copied.' });
    } catch {
      setInviteOpen(true);
    }
  };
  const copyInviteFromDialog = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(inviteUrl);
      setInviteCopyError('');
      setInviteOpen(false);
      setActionFeedback({ kind: 'success', message: 'Invite link copied.' });
    } catch {
      setInviteCopyError('Clipboard access is blocked. Select the link above and copy it.');
    }
  };
  const shareInvite = async () => {
    if (!navigator.share) {
      setInviteCopyError('Sharing is not available here. Select the link above and copy it.');
      return;
    }
    try {
      await navigator.share({ title: 'Join my Rync room', url: inviteUrl });
      setInviteOpen(false);
      setActionFeedback({ kind: 'success', message: 'Invite shared.' });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setInviteCopyError('Sharing did not open. Select the link above and copy it.');
    }
  };
  const currentQueueKey = currentTrack?.queueItemId || currentTrack?.id;
  const queueItems = snapshot.queue.filter(track => (track.queueItemId || track.id) !== currentQueueKey);

  if (screen === 'player' && !runtime) return <main className="boot-screen" aria-busy={booting}>
    <span className="wordmark"><span className="wordmark-mark"><AudioLines size={18} /></span><span>rync</span><i>.</i></span>
    {booting ? <p role="status"><LoaderCircle size={17} className="spin" /> Starting your player…</p> : <><h1>Your player stopped before loading.</h1><p role="alert">{bootError || 'Rync belum siap dibuka.'}</p><Button onClick={() => void activatePlayer()}>Try again <ArrowRight size={15} /></Button></>}
  </main>;

  if (screen === 'landing') return <>
    <main className="landing-page"><header className="landing-header"><a className="wordmark" href="#top" aria-label="Rync home"><span className="wordmark-mark"><AudioLines size={18} /></span><span>rync</span><i>.</i></a><div className="landing-header-right"><span className="landing-label">MUSIC, TOGETHER</span><Button variant="ghost" onClick={activatePlayer}>Enter <ArrowRight size={15} /></Button></div></header>
      <section className="landing-hero" id="top"><div className="landing-copy"><span className="eyebrow"><span className="live-dot" /> YOUR MUSIC, TOGETHER</span><h1>Your music.<br /><em>Together.</em></h1><p>Play from your device, share a queue, and listen in the same room. Start as a guest; no account needed.</p><div className="landing-actions"><Button className="landing-cta" onClick={activatePlayer}>Start as guest <ArrowRight size={17} /></Button></div><div className="landing-proof"><span className="live-dot" /><span>Listen Together is ready for your audio.<br /><b>Each device prepares before the shared start.</b></span></div></div>
        <section className="landing-discovery" aria-labelledby="landing-chart-title"><header><div><span className="eyebrow">TRENDING ON YOUTUBE · INDONESIA</span><h2 id="landing-chart-title">Popular right now</h2></div><span className="landing-chart-source">MUSIC</span></header>{landingChartState === 'loading' && <div className="landing-chart-state" role="status"><LoaderCircle size={16} className="spin" /> Loading current chart…</div>}{landingChartState === 'error' && <p className="landing-chart-state" role="status">Chart unavailable right now. You can still start as a guest and play your own audio.</p>}{landingChartState === 'empty' && <p className="landing-chart-state" role="status">No chart tracks are available right now. Start as a guest to play audio from your device.</p>}{landingChartState === 'ready' && <div className="landing-chart-list">{landingChart.slice(0, 5).map((track, index) => <a className="landing-chart-track" href={track.sourceUrl} target="_blank" rel="noreferrer" key={track.id}><span className="landing-chart-rank">{String(index + 1).padStart(2, '0')}</span><Artwork track={track} className="landing-chart-art" /><span className="landing-chart-copy"><strong>{track.name}</strong><small>{track.artist}</small></span><ArrowRight size={15} /></a>)}</div>}<p className="landing-chart-note">Discovery preview only · open a track on YouTube. Room playback uses supported audio sources.</p></section></section>
      <section className="landing-room-callout"><div><span className="eyebrow">RYNC LISTEN TOGETHER</span><h2>One room.<br />One shared queue.</h2></div><p>Invite friends with a link. Rync checks each device's audio readiness, then schedules the shared start.</p></section><footer className="landing-footer"><span>RYNC · MUSIC, TOGETHER</span><div><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a></div><span className="footer-note">Your library stays on this device. Room playback needs a supported audio source.</span></footer></main>
    {consentOpen && <div className="modal-backdrop" role="presentation"><section className="consent-modal" role="dialog" aria-modal="true" aria-labelledby="consent-title"><button className="modal-close" onClick={() => { setConsentOpen(false); setScreen('landing'); }} aria-label="Close"><X size={18} /></button><span className="eyebrow">BEFORE YOU START</span><h2 id="consent-title">Your privacy, clearly.</h2><p>Rync keeps your library and preferences in this browser. A room shares device status, queue, and playback state with the Rync server so a shared session can work.</p><div className="consent-links"><a href="/privacy.html" target="_blank" rel="noreferrer">Privacy policy <ArrowRight size={14} /></a><a href="/terms.html" target="_blank" rel="noreferrer">Terms of use <ArrowRight size={14} /></a></div><label className="consent-check"><input type="checkbox" checked={consentAccepted} onChange={event => setConsentAccepted(event.target.checked)} /><span>I understand how Rync stores and shares session data.</span></label>{bootError && <p className="inline-error" role="alert">{bootError}</p>}<Button className="consent-submit" disabled={!consentAccepted || booting} onClick={acceptConsent}>{booting && <LoaderCircle className="spin" size={16} />} Continue as guest</Button></section></div>}
  </>;

  return <div className="player-app"><aside className="sidebar"><a className="wordmark app-wordmark" href="#home" onClick={event => { event.preventDefault(); navigate('home'); }}><span className="wordmark-mark"><AudioLines size={18} /></span><span>rync</span><i>.</i></a><nav className="side-nav" aria-label="Main navigation"><button className={tab === 'home' ? 'selected' : ''} onClick={() => navigate('home')}><Home size={18} /> Home</button><button className={tab === 'search' ? 'selected' : ''} onClick={() => navigate('search')}><Search size={18} /> Search</button><button className={tab === 'library' ? 'selected' : ''} onClick={() => navigate('library')}><Library size={18} /> Your library</button></nav><div className="side-rule" /><div className="side-section-label">YOUR SPACE <button onClick={() => fileInput.current?.click()} aria-label="Add audio"><Plus size={15} /></button></div><button className="side-link" onClick={() => { navigate('library'); setLibraryFilter('liked'); }}><Heart size={17} /> Liked songs</button><button className="side-link" onClick={() => { navigate('library'); setLibraryFilter('files'); }}><Disc3 size={17} /> Local audio</button>{playlists.slice(0, 6).map(list => <button key={list.id} className="side-playlist" onClick={() => { navigate('library'); setLibraryFilter('playlists'); setSelectedPlaylistId(list.id); }}><span />{list.name}</button>)}<div className="sidebar-bottom"><div className="room-shortcut"><span className="room-shortcut-icon"><UsersRound size={16} /></span><span><b>Listen together</b><small>{snapshot.roomId ? `Room ${snapshot.roomId}` : 'Make a room with friends'}</small></span><button onClick={() => navigate('room')} aria-label="Open Listen together"><ArrowRight size={16} /></button></div><button className="settings-button" onClick={() => setSettingsOpen(true)}><Settings2 size={17} /> Settings <span>GUEST</span></button></div></aside>
    <main className="main-content"><header className="app-topbar"><div className="history-controls"><button aria-label="Back" onClick={() => navigate('home')}><ChevronLeft size={18} /></button><button aria-label="Forward" onClick={() => navigate('search')}><ChevronRight size={18} /></button></div><div className="topbar-spacer" />{snapshot.roomId && <button className="room-live-pill" onClick={() => navigate('room')}><span className="live-dot" /> ROOM {snapshot.roomId}</button>}<button className="theme-toggle" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button><button className="guest-pill" onClick={() => setSettingsOpen(true)}><span>G</span> Guest <ChevronDown size={14} /></button></header><div className="screen-content">
      {tab === 'home' && <section className="home-screen"><div className="greeting-line"><span className="eyebrow">YOUR MUSIC, YOUR ROOM</span><span className="home-date">{new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</span></div><h1 className="screen-title">{history.length ? 'Pick up where you left off.' : 'Start with a sound.'}</h1><div className="home-search-row"><button className="home-search" onClick={() => navigate('search')}><Search size={19} /><span>Search songs, artists, or paste an audio link</span><kbd>/</kbd></button><Button variant="outline" onClick={() => fileInput.current?.click()}><Upload size={16} /> Add audio</Button></div>{featuredTrack && <section className="continue-section"><div className="section-heading"><div><span className="eyebrow">MADE FOR THIS DEVICE</span><h2>Continue listening</h2></div><button className="text-action" onClick={() => navigate('library')}>See all <ArrowRight size={14} /></button></div><button className="featured-track" onClick={() => void playTrack(featuredTrack)} disabled={!isPlayableTrack(featuredTrack)}><Artwork track={featuredTrack} /><span className="featured-copy"><small>{featuredTrack.sourceType === 'local-file' ? 'FROM YOUR FILES' : 'RECENTLY PLAYED'}</small><strong>{featuredTrack.name}</strong><span>{featuredTrack.artist || 'Unknown artist'}</span></span><span className="featured-play"><Play size={20} fill="currentColor" /></span></button></section>}{recentTracks.length > 1 && <TrackShelf title="Recently played" subtitle="RIGHT HERE, ON THIS DEVICE" tracks={recentShelfTracks.slice(0, 8)} onPlay={playTrack} onLike={toggleFavorite} favorites={favorites} onAdd={enqueueTrack} onShowAll={() => { navigate('library'); setLibraryFilter('all'); }} />}{likedShelfTracks.length > 0 && <TrackShelf title="Liked songs" subtitle={`${favorites.length} TRACK${favorites.length === 1 ? '' : 'S'}`} tracks={likedShelfTracks.slice(0, 8)} onPlay={playTrack} onLike={toggleFavorite} favorites={favorites} onAdd={enqueueTrack} onShowAll={() => { navigate('library'); setLibraryFilter('liked'); }} />}{localShelfTracks.length > 0 && <TrackShelf title="On this device" subtitle="LOCAL AUDIO" tracks={localShelfTracks.slice(0, 8)} onPlay={playTrack} onLike={toggleFavorite} favorites={favorites} onAdd={enqueueTrack} onShowAll={() => { navigate('library'); setLibraryFilter('files'); }} />}{playlists.length > 0 && <section className="playlist-section home-playlists"><div className="section-heading"><div><span className="eyebrow">MADE BY YOU</span><h2>Your playlists</h2></div><button className="text-action" onClick={() => navigate('library')}>See all <ArrowRight size={14} /></button></div><div className="playlist-grid">{playlists.slice(0, 4).map(list => <button key={list.id} className="playlist-tile" onClick={() => { navigate('library'); setSelectedPlaylistId(list.id); }}><PlaylistArtwork tracks={list.tracks} /><b>{list.name}</b><small>{list.tracks?.length || 0} tracks</small></button>)}</div></section>}{homeChartState !== 'idle' && <section className="track-shelf"><div className="section-heading"><div><span className="eyebrow">YOUTUBE MUSIC CHARTS · INDONESIA</span><h2>{homeDiscoveryHeading}</h2></div><button className="text-action" onClick={() => navigate('search')}>Search all <ArrowRight size={14} /></button></div>{homeChartState === 'ready' && <><nav className="home-discovery-filters" aria-label="Music discovery filters">{HOME_DISCOVERY_GENRES.map(genre => <button key={genre.id} className={homeGenre === genre.id ? 'active' : ''} aria-pressed={homeGenre === genre.id} onClick={() => setHomeGenre(genre.id)}>{genre.label}</button>)}</nav><p className="home-discovery-context">{homeDiscoveryContext}</p></>}{homeChartState === 'ready' && homeRecommendations.length === 0 && <p className="inline-empty">No tracks in this style appear in the current chart.</p>}{homeChartState === 'loading' && <p className="search-status"><LoaderCircle className="spin" size={16} /> Loading music charts…</p>}{homeChartState === 'error' && <div className="home-chart-error" role="status"><p>{homeChartError === 'PROVIDER_NOT_CONFIGURED' ? 'Music discovery is not connected on this server yet. Your local library and audio playback still work.' : homeChartError === 'RATE_LIMITED' ? 'Music discovery has reached its temporary request limit. Your local library is still available.' : 'Music discovery is unavailable right now. Your local library and audio playback still work.'}</p><div><Button variant="outline" size="sm" onClick={() => void loadHomeChart(runtime!, true)}>Retry charts</Button><Button variant="ghost" size="sm" onClick={() => navigate('search')}>Search music</Button></div></div>}{homeChartState === 'empty' && <p className="inline-empty">No chart results are available right now.</p>}{homeRecommendations.length > 0 && <div className="shelf-grid">{homeRecommendations.slice(0, 12).map(track => <article className="shelf-track" key={track.id}><a className="shelf-cover-button" href={track.sourceUrl} target="_blank" rel="noreferrer" aria-label={`Open ${track.name} on YouTube; metadata only`}><Artwork track={track} /></a><div className="shelf-track-info"><a href={track.sourceUrl} target="_blank" rel="noreferrer">{track.name}</a><span>{track.artist || 'YouTube Charts'}</span></div><span className="capability-chip">YOUTUBE · METADATA</span></article>)}</div>}</section>}{shouldShowLibraryStartPrompt(Boolean(featuredTrack || playlists.length), homeChartState) && <div className="empty-home"><div className="empty-mark"><AudioLines size={27} /></div><div><h2>Your library starts here.</h2><p>Add an audio file or search YouTube for music to discover. YouTube search results are metadata; room playback needs an audio source supported by Rync.</p><div className="empty-actions"><Button onClick={() => fileInput.current?.click()}><Upload size={16} /> Add local audio</Button><Button variant="outline" onClick={() => navigate('search')}><Search size={16} /> Search music</Button></div></div></div>}<section className="room-promo"><div className="promo-copy"><span className="eyebrow">LISTEN TOGETHER</span><h2>One room.<br />One shared queue.</h2><p>Invite your friends by link. Each device shows when it's ready.</p><Button variant="outline" onClick={() => navigate('room')}>{snapshot.roomId ? 'Open your room' : 'Create a room'} <ArrowRight size={15} /></Button></div><div className="promo-visual"><div className="promo-ring ring-one" /><div className="promo-ring ring-two" /><span className="promo-center"><AudioLines size={24} /></span><span className="promo-node node-a"><Headphones size={14} /></span><span className="promo-node node-b"><Headphones size={14} /></span><span className="promo-node node-c"><Headphones size={14} /></span></div></section></section>}

      {tab === 'search' && <section className="search-screen"><div className="search-intro"><span className="eyebrow">FIND YOUR NEXT TRACK</span><h1 className="screen-title">Search</h1><p>Find music metadata, or play audio from a source Rync can synchronize.</p></div><form className="search-form" onSubmit={event => { event.preventDefault(); void runSearch(); }}><Search size={19} /><Input value={query} onChange={event => setQuery(event.target.value)} placeholder="What do you want to listen to?" aria-label="Search music" autoComplete="off" /><Button type="submit" disabled={searchState === 'loading'}>{searchState === 'loading' ? <LoaderCircle className="spin" size={17} /> : 'Search'}</Button></form><section className="search-source"><div className="source-heading"><span className="source-icon yt-icon">Y</span><span><b>YouTube discovery</b><small>Metadata only · not playable in Listen Together</small></span><button aria-label="YouTube playback information" title="YouTube API search supplies metadata, not an audio stream"><CircleHelp size={16} /></button></div></section><div className="results-area" aria-live="polite">{searchState === 'idle' && <div className="search-empty"><Search size={24} /><strong>Search for a song or artist</strong><span>Results show title, artist and source. YouTube items can be opened at YouTube, but are not playable room audio.</span>{recentQueries.length > 0 && <div className="recent-searches"><div className="recent-searches-header"><span>RECENT SEARCHES</span><button className="recent-clear" onClick={clearRecentQueries}>Clear</button></div>{recentQueries.map(item => <button className="recent-query" key={item} aria-label={`Search again for ${item}`} onClick={() => setQuery(item)}><Search size={14} /><span>{item}</span><ArrowRight size={14} /></button>)}</div>}</div>}{searchState === 'loading' && !results.length && <div className="search-status"><LoaderCircle className="spin" size={18} /> Searching…</div>}{searchState === 'loading' && results.length > 0 && <p className="search-discovery-status" role="status"><LoaderCircle className="spin" size={13} /> Finding more music…</p>}{searchState === 'empty' && <div className="search-empty"><Music2 size={23} /><strong>No results for “{query}”</strong><span>Try another title or artist.</span></div>}{searchState === 'error' && <div className="search-error" role="alert"><strong>Search couldn't finish.</strong><span>{searchError}</span><Button variant="outline" size="sm" onClick={() => void runSearch()}>Try again</Button></div>}{searchState === 'ready' && searchError && <div className="search-provider-error" role="status"><span>Showing matches from your library. Online discovery is unavailable.</span><Button variant="ghost" size="sm" onClick={() => void runSearch()}>Retry</Button></div>}{results.length > 0 && (searchState === 'ready' || searchState === 'loading') && <div className="result-list">{results.map(track => <article className="result-row" key={track.id}><Artwork track={track} /><div className="result-copy"><strong>{track.name}</strong><span>{track.artist || 'YouTube'} · {durationLabel(track.duration)}</span></div>{track.searchOrigin === 'library' ? <div className="search-result-actions"><span className="capability-chip">{track.sourceType === 'local-file' ? 'On device' : 'Playable audio'}</span><button className="result-play" aria-label={`Play ${track.name}`} onClick={() => void playTrack(track)}><Play size={15} fill="currentColor" /></button><button className="icon-action" aria-label={`Add ${track.name} to queue`} onClick={() => void enqueueTrack(track)}><Plus size={17} /></button></div> : <><span className="capability-chip">Metadata</span><a className="open-source" href={track.sourceUrl || `https://www.youtube.com/watch?v=${track.sourceId}`} target="_blank" rel="noreferrer">Open source <ArrowRight size={14} /></a></>}{track.searchOrigin === 'library' && <button className="icon-action" aria-label={`Like ${track.name}`} onClick={() => void toggleFavorite(track)}><Heart size={17} /></button>}</article>)}</div>}</div><section className="direct-audio-section"><div><span className="eyebrow">AUDIO SOURCE</span><h2>Play a direct audio link</h2><p>Use a direct MP3, WAV, OGG, M4A, or compatible audio stream URL.</p></div><form className="direct-form" onSubmit={addDirectAudio}><Input type="url" value={directUrl} onChange={event => setDirectUrl(event.target.value)} placeholder="https://example.com/track.mp3" aria-label="Direct audio URL" /><Button type="submit" disabled={!runtime || busyTrack === 'direct-url'}>{busyTrack === 'direct-url' ? <LoaderCircle className="spin" size={16} /> : <Play size={15} fill="currentColor" />} Play audio</Button></form>{directError && <p className="inline-error" role="alert">{directError}</p>}</section></section>}

      {tab === 'library' && <section className="library-screen">{showLibraryOverview && <><div className="library-header"><div><span className="eyebrow">YOUR COLLECTION</span><h1 className="screen-title">Your library</h1><p>Saved on this device. No account required.</p></div><Button onClick={() => fileInput.current?.click()}><Plus size={16} /> Add audio</Button></div><div className="library-filters"><button className={libraryFilter === 'all' ? 'active' : ''} onClick={() => setLibraryFilter('all')}>All</button><button className={libraryFilter === 'liked' ? 'active' : ''} onClick={() => setLibraryFilter('liked')}><Heart size={14} /> Liked</button><button className={libraryFilter === 'files' ? 'active' : ''} onClick={() => setLibraryFilter('files')}><Disc3 size={14} /> Audio files</button><button className={libraryFilter === 'playlists' ? 'active' : ''} onClick={() => setLibraryFilter('playlists')}><ListMusic size={14} /> Playlists</button></div>{libraryMessage && <p className="inline-error" role="alert">{libraryMessage}</p>}{(libraryFilter === 'all' || libraryFilter === 'liked') && favorites.length > 0 && <LibraryGroup title="Liked songs" count={favorites.length} tracks={favorites} onPlay={playTrack} onLike={toggleFavorite} favorites={favorites} onAddToQueue={enqueueTrack} />}{(libraryFilter === 'all' || libraryFilter === 'files') && localTracks.length > 0 && <LibraryGroup title="Audio files" count={localTracks.length} tracks={localTracks} onPlay={playTrack} onLike={toggleFavorite} favorites={favorites} onAddToQueue={enqueueTrack} />}{libraryFilter === 'all' && recentLibraryTracks.length > 0 && <LibraryGroup title="Recently played" count={recentLibraryTracks.length} tracks={recentLibraryTracks} onPlay={playTrack} onLike={toggleFavorite} favorites={favorites} onAddToQueue={enqueueTrack} />}{(libraryFilter === 'all' || libraryFilter === 'playlists') && libraryEmptyState.showPlaylistSection && <div className="playlist-section"><div className="section-heading"><div><span className="eyebrow">YOUR PLAYLISTS</span><h2>Playlists</h2></div><Dialog open={playlistDialogOpen} onOpenChange={setPlaylistDialogOpen}><DialogTrigger asChild><Button variant="ghost" className="text-action"><Plus size={15} /> New playlist</Button></DialogTrigger><DialogContent><form onSubmit={createPlaylist}><DialogHeader><DialogTitle>New playlist</DialogTitle><DialogDescription>Give your tracks a place to live.</DialogDescription></DialogHeader><Input autoFocus value={newPlaylistName} onChange={event => setNewPlaylistName(event.target.value)} placeholder="Playlist name" aria-label="Playlist name" maxLength={80} /><DialogFooter><Button type="button" variant="outline" onClick={() => setPlaylistDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={!newPlaylistName.trim() || !runtime}>Create playlist</Button></DialogFooter></form></DialogContent></Dialog></div>{playlists.length ? <div className="playlist-grid">{playlists.map(list => <button key={list.id} className="playlist-tile" onClick={() => setSelectedPlaylistId(list.id)}><PlaylistArtwork tracks={list.tracks} /><b>{list.name}</b><small>{list.tracks?.length || 0} tracks</small></button>)}</div> : libraryFilter === 'playlists' || (libraryFilter === 'all' && Boolean(favorites.length || localTracks.length || recentLibraryTracks.length)) ? <div className="inline-empty">No playlists yet. Make one from a track in your library.</div> : null}</div>}</>}{selectedPlaylist && <section className="library-group playlist-detail"><div className="section-heading"><div><span className="eyebrow">PLAYLIST · {selectedPlaylist.tracks?.length || 0} TRACKS</span><h2>{selectedPlaylist.name}</h2></div><div className="playlist-header-actions"><Button variant="ghost" onClick={() => setSelectedPlaylistId(null)}><ChevronLeft size={15} /> Playlists</Button><Button variant="outline" onClick={() => void playPlaylist(selectedPlaylist)}>Play playlist <Play size={14} fill="currentColor" /></Button><DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Playlist actions"><MoreHorizontal size={18} /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={beginRenamePlaylist}>Rename playlist</DropdownMenuItem><DropdownMenuItem variant="destructive" onSelect={() => setDeletePlaylistDialogOpen(true)}>Delete playlist</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div></div>{selectedPlaylist.tracks?.length ? <div className="track-table">{selectedPlaylist.tracks.map(track => <div className="track-row" key={track.id}><button className="row-play" onClick={() => void playTrack(track)} aria-label={`Play ${track.name}`}><Play size={16} fill="currentColor" /></button><Artwork track={track} /><button className="row-title" onClick={() => void playTrack(track)}><strong>{track.name}</strong><span>{track.artist || 'Unknown artist'}</span></button><span className="row-source">{sourceLabel(track.sourceType)}</span><button className="icon-action" onClick={() => void removeTrackFromPlaylist(selectedPlaylist.id, track.id)} aria-label={`Remove ${track.name} from playlist`}><X size={16} /></button></div>)}</div> : <div className="inline-empty">This playlist is empty. Add a track from your local library below.</div>}<div className="playlist-add-list"><h3>Add from your library</h3>{playlistCandidates.length ? playlistCandidates.map(track => <div className="track-row" key={track.id}><Artwork track={track} /><span className="row-title"><strong>{track.name}</strong><span>{track.artist || sourceLabel(track.sourceType)}</span></span><button className="icon-action" onClick={() => void addTrackToPlaylist(selectedPlaylist.id, track)} aria-label={`Add ${track.name} to playlist`}><Plus size={16} /></button></div>) : <p className="inline-empty">No other playable tracks in your library yet.</p>}</div></section>}{showLibraryOverview && libraryEmptyState.kind && <div className="library-empty"><span className="empty-mark"><Library size={24} /></span><h2>{libraryEmptyState.kind === 'all' ? 'Your library starts here.' : libraryEmptyState.kind === 'liked' ? 'No liked songs yet.' : 'No audio files yet.'}</h2><p>{libraryEmptyState.kind === 'all' ? 'Import audio from this device, or find a compatible audio source in Search.' : libraryEmptyState.kind === 'liked' ? 'Like tracks from your playable library and they will show up here.' : 'Add audio from this device to build your personal collection.'}</p>{libraryEmptyState.kind === 'liked' ? <Button variant="outline" onClick={() => setLibraryFilter('all')}><Library size={15} /> Browse all tracks</Button> : <div className="empty-actions"><Button onClick={() => fileInput.current?.click()}><Upload size={15} /> Add local audio</Button>{libraryEmptyState.kind === 'all' && <Button variant="outline" onClick={() => navigate('search')}><Search size={15} /> Search music</Button>}</div>}</div>}</section>}

      {tab === 'room' && <section className="room-screen"><div className="room-heading"><span className="eyebrow">RYNC LISTEN TOGETHER</span><h1 className="screen-title">Listen together.</h1><p>One shared queue. Each device reports its own readiness.</p></div>{!snapshot.roomId ? <div className="room-entry-grid"><section className="room-entry-primary"><span className="room-entry-number">01 / HOST</span><div className="room-entry-icon"><Radio size={20} /></div><h2>Start a room.</h2><p>Create an invite link and keep this device in control of playback.</p><Button onClick={() => void createRoom()} disabled={!runtime || booting}>Create room <ArrowRight size={16} /></Button></section><section className="room-entry-join"><span className="room-entry-number">02 / JOIN</span><div className="room-entry-icon"><UsersRound size={20} /></div><h2>Join your friends.</h2><p>Enter the four-character code from the room invite.</p><form onSubmit={joinRoom}><Input value={roomInput} onChange={event => setRoomInput(event.target.value.toUpperCase().slice(0, 4))} placeholder="ROOM CODE" aria-label="Room code" maxLength={4} /><Button type="submit" variant="outline" disabled={!runtime}>Join <ArrowRight size={15} /></Button></form></section></div> : <div className="active-room"><header className="active-room-header"><div><span className="room-entry-number">LIVE ROOM · {snapshot.isHost ? 'HOST' : 'GUEST'}</span><h2>{snapshot.roomId}</h2><p>{snapshot.peers.length || 1} device{snapshot.peers.length === 1 ? '' : 's'} connected · {snapshot.isHost ? 'You control playback' : 'Host controls playback'}</p></div><div className="room-header-actions"><Button variant="outline" onClick={() => void openInvite()}><UsersRound size={15} /> Copy invite</Button><Button variant="ghost" onClick={() => { playerController?.leaveRoom(); setRoomMessage(''); refreshSnapshot(); }} aria-label="Leave room"><X size={17} /></Button></div></header><div className="room-now-playing"><Artwork track={currentTrack} /><div><span className="eyebrow">NOW IN THE ROOM</span><h3>{currentTrack?.name || 'Choose audio to begin'}</h3><p>{currentTrack?.artist || 'Ready when the host is.'}</p></div><span className={snapshot.playing ? 'playing-indicator' : 'waiting-indicator'}>{snapshot.playing ? <><span className="live-dot" /> PLAYING</> : 'WAITING'}</span></div><section className="peer-section"><div className="section-heading"><div><span className="eyebrow">ROOM READINESS</span><h3>Devices</h3></div><span className="peer-count">{snapshot.peers.filter(peer => getPeerReadinessForTrack(peer, currentTrack?.id) === 'READY').length} ready / {snapshot.peers.length}</span></div><div className="peer-list">{snapshot.peers.map((peer, index) => <div className="peer-row" key={peer.id || index}><span className="peer-avatar"><Headphones size={16} /></span><span><b>{peer.deviceName || `Device ${index + 1}`}{peer.isHost ? ' · Host' : ''}</b><small>{peer.audioRoute === 'p2p' ? 'Peer connection' : peer.audioRoute === 'relay' ? 'Relay connection' : 'Checking connection'}</small></span><span className={`peer-status status-${getPeerReadinessForTrack(peer, currentTrack?.id).toLowerCase()}`}><i />{statusLabel(getPeerReadinessForTrack(peer, currentTrack?.id))}</span></div>)}</div><p className="room-hint">A device joins playback when its audio is ready. A slower device won't hold up the others.</p></section><section className="room-controls"><div><span className="eyebrow">SHARED QUEUE</span><h3>{queueItems.length} upcoming</h3></div><div className="room-control-actions">{snapshot.isHost && <Button onClick={togglePlay} disabled={!currentTrack}>{snapshot.playing ? <Pause size={15} /> : <Play size={15} fill="currentColor" />}{snapshot.playing ? 'Pause room' : 'Start room'}</Button>}<Button variant="outline" onClick={() => fileInput.current?.click()}><Plus size={15} /> Add audio</Button><Button variant="ghost" onClick={() => setQueueOpen(true)}>View queue <ArrowRight size={15} /></Button></div></section>{queueItems.length > 0 && <QueueList queue={queueItems.slice(0, 4)} current={currentTrack} pendingIds={pendingQueueActions} pendingAddIds={pendingQueueAdds} pendingMoveIds={pendingQueueMoves} onPlay={playQueueTrack} onRemove={snapshot.isHost || !snapshot.roomId ? removeQueueTrack : undefined} onMove={snapshot.isHost || !snapshot.roomId ? moveQueueTrack : undefined} />}</div>}{roomMessage && <p className="room-message" role="status">{roomMessage}</p>}</section>}

      {tab === 'queue' && <section className="queue-screen"><div className="library-header"><div><span className="eyebrow">UP NEXT</span><h1 className="screen-title">Queue</h1><p>{snapshot.roomId ? `Shared with room ${snapshot.roomId}` : 'Only on this device'}</p></div><Button variant="outline" onClick={() => navigate('search')}><Plus size={15} /> Find music</Button></div><div className="queue-current-label">NOW PLAYING</div>{currentTrack && <TrackRow track={currentTrack} active playing={snapshot.playing} onPlay={togglePlay} onLike={() => void toggleFavorite(currentTrack)} liked={isFavorite} />}{queueItems.length ? <><div className="queue-current-label queue-upnext">NEXT IN QUEUE <span>{queueItems.length}</span></div><QueueList queue={queueItems} current={currentTrack} pendingIds={pendingQueueActions} pendingAddIds={pendingQueueAdds} pendingMoveIds={pendingQueueMoves} onPlay={playQueueTrack} onRemove={snapshot.isHost || !snapshot.roomId ? removeQueueTrack : undefined} onMove={snapshot.isHost || !snapshot.roomId ? moveQueueTrack : undefined} /></> : <div className="inline-empty">Your queue is clear. Search for music or add a local audio file.</div>}</section>}
    </div>
    <MiniPlayer onExpand={() => setNowPlayingOpen(true)} track={currentTrack} playing={snapshot.playing} position={snapshot.position} duration={snapshot.duration} volume={snapshot.volume} repeatMode={snapshot.repeatMode} shuffle={snapshot.shuffle} onPlay={togglePlay} onPrevious={previousTrack} onNext={nextTrack} onSeek={seek} onVolume={setVolume} onQueue={() => setQueueOpen(true)} onLike={() => currentTrack && void toggleFavorite(currentTrack)} onRepeat={cycleRepeat} onShuffle={toggleShuffle} liked={isFavorite} />
    <Dialog open={nowPlayingOpen} onOpenChange={setNowPlayingOpen}><DialogContent className="now-playing-dialog" aria-label="Now playing"><DialogHeader><DialogTitle>Now playing</DialogTitle><DialogDescription>Playback controls for this device.</DialogDescription></DialogHeader><div className="now-playing-view"><Artwork track={currentTrack} className="now-playing-art" /><div className="now-playing-copy"><h2>{currentTrack?.name || 'Nothing playing yet'}</h2><p>{currentTrack?.artist || 'Choose audio to start listening'}</p></div><div className="now-playing-progress"><span>{durationLabel(snapshot.position)}</span><input type="range" min={0} max={snapshot.duration || 1} value={Math.min(snapshot.position, snapshot.duration || 1)} onChange={event => seek(Number(event.target.value))} aria-label="Now playing position" aria-valuetext={`${durationLabel(snapshot.position)} of ${durationLabel(snapshot.duration)}`} /><span>{durationLabel(snapshot.duration)}</span></div><div className="now-playing-transport"><button aria-label="Previous track" onClick={() => void previousTrack()} disabled={!currentTrack}><ArrowRight className="previous-icon" size={20} /></button><button className="now-playing-play" aria-label={snapshot.playing ? 'Pause' : 'Play'} onClick={togglePlay} disabled={!currentTrack}>{snapshot.playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}</button><button aria-label="Next track" onClick={() => void nextTrack()} disabled={!currentTrack}><ArrowRight size={20} /></button></div><div className="now-playing-actions"><button className={isFavorite ? 'liked' : ''} aria-label={isFavorite ? 'Remove from liked songs' : 'Add to liked songs'} onClick={() => currentTrack && void toggleFavorite(currentTrack)} disabled={!currentTrack}><Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} /></button><button aria-label={`Shuffle ${snapshot.shuffle ? 'on' : 'off'}`} onClick={toggleShuffle}><Shuffle size={18} /></button><button aria-label={`Repeat ${snapshot.repeatMode}`} onClick={cycleRepeat}><Repeat size={18} /></button><Button variant="outline" onClick={() => { setNowPlayingOpen(false); setQueueOpen(true); }}><ListMusic size={16} /> Open queue</Button></div></div></DialogContent></Dialog>
    <nav className="mobile-nav" aria-label="Main navigation"><button className={tab === 'home' ? 'selected' : ''} onClick={() => navigate('home')}><Home size={19} /><span>Home</span></button><button className={tab === 'search' ? 'selected' : ''} onClick={() => navigate('search')}><Search size={19} /><span>Search</span></button><button className={tab === 'library' ? 'selected' : ''} onClick={() => navigate('library')}><Library size={19} /><span>Library</span></button><button className={tab === 'room' ? 'selected' : ''} onClick={() => navigate('room')}><UsersRound size={19} /><span>Room</span></button></nav></main>
    <input ref={fileInput} className="visually-hidden" type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac" multiple aria-label="Choose audio files" onChange={event => { const files = Array.from(event.currentTarget.files || []); event.currentTarget.value = ''; void uploadFiles(files); }} />
    {actionFeedback && <div className={`action-feedback action-feedback-${actionFeedback.kind}`} role={actionFeedback.kind === 'error' ? 'alert' : 'status'}><span>{actionFeedback.message}</span><Button variant="ghost" size="sm" onClick={() => setActionFeedback(null)}>Dismiss</Button></div>}{queueActionToast && <div className="queue-action-toast" role="status"><span>{queueActionToast}</span>{queueUndoAvailable && <Button variant="outline" size="sm" onClick={() => void restoreQueueUndo()}>Undo</Button>}</div>}{booting && <div className="boot-toast" role="status"><LoaderCircle size={16} className="spin" /> Starting your player…</div>}{bootError && <div className="error-banner" role="alert"><span>{bootError}</span><Button variant="ghost" size="sm" onClick={() => setBootError('')}>Dismiss</Button></div>}
    <Dialog open={queueOpen} onOpenChange={setQueueOpen}><DialogContent className="queue-drawer" aria-label="Playback queue" showCloseButton={false}><header><div><span className="eyebrow">UP NEXT</span><DialogTitle>Queue</DialogTitle><DialogDescription className="visually-hidden">Current track and shared queue controls.</DialogDescription></div><div className="queue-drawer-actions">{queueUndoAvailable && <Button variant="outline" size="sm" onClick={() => void restoreQueueUndo()}>Undo</Button>}{queueItems.length > 0 && (snapshot.isHost || !snapshot.roomId) && <Button variant="ghost" size="sm" onClick={() => void clearUpcomingQueue()}>Clear upcoming</Button>}<Button variant="ghost" size="icon" aria-label="Close queue" onClick={() => setQueueOpen(false)}><X size={18} /></Button></div></header>{queueUndoMessage && <p className="queue-undo-message" role="status">{queueUndoMessage}</p>}{currentTrack && <><p className="queue-section-label">NOW PLAYING</p><TrackRow track={currentTrack} active playing={snapshot.playing} onPlay={togglePlay} onLike={() => void toggleFavorite(currentTrack)} liked={isFavorite} /></>}<p className="queue-section-label">NEXT UP · {queueItems.length}</p>{queueItems.length ? <QueueList queue={queueItems} current={currentTrack} pendingIds={pendingQueueActions} pendingAddIds={pendingQueueAdds} pendingMoveIds={pendingQueueMoves} onPlay={playQueueTrack} onRemove={snapshot.isHost || !snapshot.roomId ? removeQueueTrack : undefined} onMove={snapshot.isHost || !snapshot.roomId ? moveQueueTrack : undefined} /> : <div className="drawer-empty">No tracks in the queue.</div>}</DialogContent></Dialog>
    <Dialog open={renamePlaylistDialogOpen} onOpenChange={setRenamePlaylistDialogOpen}><DialogContent><form onSubmit={savePlaylistName}><DialogHeader><DialogTitle>Rename playlist</DialogTitle><DialogDescription>Choose a new name for {selectedPlaylist?.name || 'this playlist'}.</DialogDescription></DialogHeader><Input autoFocus value={renamePlaylistName} onChange={event => setRenamePlaylistName(event.target.value)} placeholder="New playlist name" aria-label="New playlist name" maxLength={80} /><DialogFooter><Button type="button" variant="outline" onClick={() => setRenamePlaylistDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={!renamePlaylistName.trim()}>Save name</Button></DialogFooter></form></DialogContent></Dialog>
    <Dialog open={deletePlaylistDialogOpen} onOpenChange={setDeletePlaylistDialogOpen}><DialogContent><DialogHeader><DialogTitle>Delete playlist?</DialogTitle><DialogDescription>“{selectedPlaylist?.name || 'This playlist'}” will be removed from this device.</DialogDescription></DialogHeader><DialogFooter><Button type="button" variant="outline" onClick={() => setDeletePlaylistDialogOpen(false)}>Cancel</Button><Button variant="destructive" onClick={() => void deleteSelectedPlaylist()}>Delete playlist</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={inviteOpen} onOpenChange={setInviteOpen}><DialogContent><DialogHeader><DialogTitle>Invite friends</DialogTitle><DialogDescription>Anyone with this link can join room {snapshot.roomId}. No account needed.</DialogDescription></DialogHeader><Input type="url" readOnly value={inviteUrl} aria-label="Room invite link" onFocus={event => event.currentTarget.select()} />{inviteCopyError && <p className="inline-error" role="alert">{inviteCopyError}</p>}<DialogFooter>{typeof navigator.share === 'function' && <Button type="button" variant="outline" onClick={() => void shareInvite()}><Share2 size={15} /> Share</Button>}<Button type="button" onClick={() => void copyInviteFromDialog()}>Copy link</Button></DialogFooter></DialogContent></Dialog>
    {settingsOpen && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setSettingsOpen(false); }}><section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title"><header><div><span className="eyebrow">YOUR RYNC</span><h2 id="settings-title">Settings</h2></div><Button variant="ghost" size="icon" aria-label="Close settings" onClick={() => setSettingsOpen(false)}><X size={18} /></Button></header><div className="settings-item"><span className="settings-icon"><Moon size={16} /></span><span><b>Appearance</b><small>Choose a theme for your player</small></span><button className="theme-switch" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Dark' : 'Light'} <ChevronDown size={13} /></button></div><div className="settings-item"><span className="settings-icon"><Headphones size={16} /></span><span><b>Listening as guest</b><small>Library stays on this device</small></span><span className="guest-state">ACTIVE</span></div><div className="settings-item"><span className="settings-icon"><Volume2 size={16} /></span><span><b>Output volume</b><small>Local to this device</small></span><span className="guest-state">{Math.round(snapshot.volume * 100)}%</span></div><footer><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><button onClick={() => { localStorage.removeItem(CONSENT_KEY); window.location.reload(); }}>Reset consent</button></footer></section></div>}
  </div>;
}

function PlaylistArtwork({ tracks, className = '' }: { tracks?: Track[]; className?: string }) {
  const covers = getPlaylistArtwork(tracks);
  return <span className={`playlist-art ${covers.length ? `has-covers cover-count-${covers.length}` : 'playlist-art-empty'} ${className}`} aria-hidden="true">
    {covers.length ? covers.map(thumbnail => <img key={thumbnail} src={thumbnail} alt="" loading="lazy" />) : <ListMusic size={23} />}
  </span>;
}

function TrackShelf({ title, subtitle, tracks, onPlay, onLike, favorites, onShowAll, onAdd }: { title: string; subtitle: string; tracks: Track[]; onPlay: (track: Track) => void; onLike: (track: Track) => void; favorites: Track[]; onShowAll: () => void; onAdd: (track: Track) => void }) {
  return <section className="track-shelf"><div className="section-heading"><div><span className="eyebrow">{subtitle}</span><h2>{title}</h2></div><button className="text-action" onClick={onShowAll}>Show all <ArrowRight size={14} /></button></div><div className="shelf-grid">{tracks.map(track => <article className="shelf-track" key={track.id}><button className="shelf-cover-button" onClick={() => onPlay(track)} aria-label={`Play ${track.name}`} disabled={!isPlayableTrack(track)}><Artwork track={track} /><span className="shelf-play"><Play size={19} fill="currentColor" /></span></button><div className="shelf-track-info"><button onClick={() => onPlay(track)} disabled={!isPlayableTrack(track)}>{track.name}</button><span>{track.artist || sourceLabel(track.sourceType)}</span></div><button className="shelf-add" aria-label={`Add ${track.name} to queue`} onClick={() => onAdd(track)} disabled={!isPlayableTrack(track)}><Plus size={15} /></button><button className={`shelf-like ${favorites.some(item => item.id === track.id) ? 'liked' : ''}`} aria-label={favorites.some(item => item.id === track.id) ? `Remove ${track.name} from liked songs` : `Add ${track.name} to liked songs`} onClick={() => onLike(track)}><Heart size={15} fill={favorites.some(item => item.id === track.id) ? 'currentColor' : 'none'} /></button></article>)}</div></section>;
}
function LibraryGroup({ title, count, tracks, onPlay, onLike, favorites, onAddToQueue }: { title: string; count: number; tracks: Track[]; onPlay: (track: Track) => void; onLike: (track: Track) => void; favorites: Track[]; onAddToQueue: (track: Track) => void }) {
  return <section className="library-group"><div className="section-heading"><div><span className="eyebrow">{count} TRACKS</span><h2>{title}</h2></div></div><div className="track-table">{tracks.map(track => <TrackRow key={track.id} track={track} onPlay={() => onPlay(track)} onLike={() => onLike(track)} onAddToQueue={() => onAddToQueue(track)} liked={favorites.some(item => item.id === track.id)} />)}</div></section>;
}
function TrackRow({ track, active = false, playing = false, onPlay, onLike, onAddToQueue, liked = false }: { track: Track; active?: boolean; playing?: boolean; onPlay: () => void; onLike: () => void; onAddToQueue?: () => void; liked?: boolean }) {
  return <div className={`track-row ${active ? 'row-active' : ''}`}><button className="row-play" onClick={onPlay} aria-label={`${playing ? 'Pause' : 'Play'} ${track.name}`}>{active && playing ? <AudioLines size={16} /> : <Play size={16} fill="currentColor" />}</button><Artwork track={track} /><button className="row-title" onClick={onPlay} disabled={!isPlayableTrack(track)}><strong>{track.name}</strong><span>{track.artist || 'Unknown artist'}</span></button><span className="row-source">{sourceLabel(track.sourceType)}</span><span className="row-duration">{durationLabel(track.duration)}</span>{onAddToQueue && <button className="icon-action" aria-label={`Add ${track.name} to queue`} onClick={onAddToQueue} disabled={!isPlayableTrack(track)}><Plus size={16} /></button>}<button className={`icon-action ${liked ? 'liked' : ''}`} onClick={onLike} aria-label={liked ? 'Remove from liked songs' : 'Add to liked songs'}><Heart size={16} fill={liked ? 'currentColor' : 'none'} /></button></div>;
}
function QueueList({ queue, current, onPlay, onRemove, onMove, pendingIds = [], pendingAddIds = [], pendingMoveIds = [] }: { queue: Track[]; current: Track | null; onPlay: (track: Track) => void; onRemove?: (track: Track) => void; onMove?: (track: Track, direction: number) => void; pendingIds?: string[]; pendingAddIds?: string[]; pendingMoveIds?: string[] }) {
  return <div className="queue-list">{queue.map((track, index) => { const key = track.queueItemId || track.id; const pending = pendingIds.includes(key); const pendingAdd = pendingAddIds.includes(key); const pendingMove = pendingMoveIds.includes(key); const reorderPending = pendingMoveIds.length > 0; return <article className="queue-row" key={key} aria-busy={pending || pendingAdd || pendingMove}><span className="queue-index">{String(index + 1).padStart(2, '0')}</span><Artwork track={track} /><button className="queue-title" onClick={() => onPlay(track)} disabled={!isPlayableTrack(track)}><strong>{track.name}</strong><span>{track.artist || 'Unknown artist'}{track.addedBy ? ` · added by ${track.addedBy}` : ''}{pendingAdd && <small className="queue-pending-label"> · syncing</small>}{pendingMove && <small className="queue-pending-label"> · saving order</small>}</span></button>{current?.id === track.id ? <span className="queue-current">CURRENT</span> : <button className="queue-play" onClick={() => onPlay(track)} aria-label={`Play ${track.name}`} disabled={!isPlayableTrack(track)}><Play size={15} fill="currentColor" /></button>}{onMove && <><button className="queue-play" onClick={() => onMove(track, -1)} disabled={pending || pendingAdd || reorderPending || index === 0} aria-label={`Move ${track.name} up`}><ArrowUp size={15} /></button><button className="queue-play" onClick={() => onMove(track, 1)} disabled={pending || pendingAdd || reorderPending || index === queue.length - 1} aria-label={`Move ${track.name} down`}><ArrowDown size={15} /></button></>}{onRemove && <button className="queue-play" onClick={() => void onRemove(track)} disabled={pending || pendingAdd || reorderPending} aria-label={pending ? `Removing ${track.name} from queue` : `Remove ${track.name} from queue`}>{pending ? <LoaderCircle size={15} className="spin" /> : <Trash2 size={15} />}</button>}</article>; })}</div>;
}
function MiniPlayer({ onExpand, track, playing, position, duration, volume, repeatMode, shuffle, onPlay, onPrevious, onNext, onSeek, onVolume, onQueue, onLike, onRepeat, onShuffle, liked }: { track: Track | null; playing: boolean; position: number; duration: number; volume: number; repeatMode: 'off' | 'all' | 'one'; shuffle: boolean; onPlay: () => void; onPrevious: () => void; onNext: () => void; onSeek: (value: number) => void; onVolume: (value: number) => void; onQueue: () => void; onLike: () => void; onRepeat: () => void; onShuffle: () => void; liked: boolean; onExpand: () => void }) {
  const progress = duration > 0 ? Math.min(100, position / duration * 100) : 0;
  return <><footer className="mini-player"><div className="mini-track"><Artwork track={track} /><div><b>{track?.name || 'Nothing playing yet'}</b><span>{track?.artist || 'Choose audio to start listening'}</span></div><button className="expand-player" aria-label="Open now playing" onClick={onExpand}><Expand size={15} /></button><button className={`icon-action mini-like ${liked ? 'liked' : ''}`} onClick={onLike} aria-label="Like current track" disabled={!track}><Heart size={16} fill={liked ? 'currentColor' : 'none'} /></button></div><div className="mini-transport"><div className="mini-buttons"><button aria-label="Previous track" disabled={!track} onClick={onPrevious}><ArrowRight className="previous-icon" size={16} /></button><button className="mini-play" aria-label={playing ? 'Pause' : 'Play'} onClick={onPlay} disabled={!track}>{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button><button aria-label="Next track" disabled={!track} onClick={onNext}><ArrowRight size={16} /></button></div><div className="progress-line"><span>{durationLabel(position)}</span><input type="range" min={0} max={duration || 1} value={Math.min(position, duration || 1)} onChange={event => onSeek(Number(event.target.value))} aria-label="Playback position" aria-valuetext={`${durationLabel(position)} of ${durationLabel(duration)}`} disabled={!track} style={{ '--progress': `${progress}%` } as React.CSSProperties} /><span>{durationLabel(duration)}</span></div></div><div className="mini-extras"><button className={shuffle ? 'mode-action mode-active' : 'mode-action'} aria-label={`Shuffle ${shuffle ? 'on' : 'off'}`} aria-pressed={shuffle} onClick={onShuffle}><Shuffle size={16} /></button><button className={repeatMode !== 'off' ? 'mode-action mode-active' : 'mode-action'} aria-label={`Repeat ${repeatMode}`} aria-pressed={repeatMode !== 'off'} onClick={onRepeat}><Repeat size={16} /></button><button className="queue-action" aria-label="Open queue" onClick={onQueue}><ListMusic size={17} /></button><Volume2 size={17} /><input type="range" min={0} max={1} step={0.01} value={volume} onChange={event => onVolume(Number(event.target.value))} aria-label="Device volume" aria-valuetext={`${Math.round(volume * 100)}%`} /></div></footer></>;
}
