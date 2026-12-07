export type LibraryPlaylist = { id: string; name: string; tracks?: unknown[] };

export function resolveLibraryScreen<T extends LibraryPlaylist>(
  selectedPlaylistId: string | null,
  playlists: T[],
) {
  const selectedPlaylist = playlists.find(playlist => playlist.id === selectedPlaylistId) || null;
  return {
    mode: selectedPlaylist ? 'playlist' as const : 'overview' as const,
    selectedPlaylist,
    showOverview: !selectedPlaylist,
  };
}
