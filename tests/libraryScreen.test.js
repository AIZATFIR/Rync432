import { describe, expect, it } from 'vitest';
import { resolveLibraryScreen } from '../frontend/src/lib/libraryScreen.ts';

describe('library screen selection', () => {
  const playlists = [
    { id: 'mix-a', name: 'Night drive', tracks: [{ id: 'track-a', name: 'Track A' }] },
    { id: 'mix-b', name: 'Morning', tracks: [] },
  ];

  it('shows a focused playlist detail when a playlist is selected', () => {
    expect(resolveLibraryScreen('mix-a', playlists)).toEqual({
      mode: 'playlist',
      selectedPlaylist: playlists[0],
      showOverview: false,
    });
  });

  it('returns to the library overview when there is no valid playlist selection', () => {
    expect(resolveLibraryScreen(null, playlists)).toEqual({ mode: 'overview', selectedPlaylist: null, showOverview: true });
    expect(resolveLibraryScreen('deleted-playlist', playlists)).toEqual({ mode: 'overview', selectedPlaylist: null, showOverview: true });
  });
});
