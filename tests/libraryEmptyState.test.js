import { describe, expect, it } from 'vitest';
import { resolveLibraryEmptyState } from '../frontend/src/lib/libraryEmptyState.ts';

describe('library empty states', () => {
  it('shows one collection start state instead of stacking an empty-playlist hint', () => {
    expect(resolveLibraryEmptyState('all', { favorites: 0, files: 0, recent: 0, playlists: 0 })).toEqual({ kind: 'all', showPlaylistSection: false });
  });

  it('keeps empty playlist guidance inside the Playlists filter', () => {
    expect(resolveLibraryEmptyState('playlists', { favorites: 0, files: 0, recent: 0, playlists: 0 })).toEqual({ kind: null, showPlaylistSection: true });
  });

  it('labels empty filters specifically and leaves populated filters alone', () => {
    expect(resolveLibraryEmptyState('liked', { favorites: 0, files: 1, recent: 0, playlists: 0 }).kind).toBe('liked');
    expect(resolveLibraryEmptyState('files', { favorites: 1, files: 0, recent: 0, playlists: 1 }).kind).toBe('files');
    expect(resolveLibraryEmptyState('all', { favorites: 1, files: 0, recent: 0, playlists: 0 }).kind).toBe(null);
  });
});
