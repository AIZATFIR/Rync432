export type LibraryEmptyFilter = 'all' | 'liked' | 'files' | 'playlists';

export type LibraryCounts = {
  favorites: number;
  files: number;
  recent: number;
  playlists: number;
};

export function resolveLibraryEmptyState(filter: LibraryEmptyFilter, counts: LibraryCounts) {
  const hasTracks = counts.favorites + counts.files + counts.recent > 0;
  const kind = filter === 'liked' && counts.favorites === 0
    ? 'liked'
    : filter === 'files' && counts.files === 0
      ? 'files'
      : filter === 'all' && !hasTracks && counts.playlists === 0
        ? 'all'
        : null;
  const showPlaylistSection = filter === 'playlists' || counts.playlists > 0 || (filter === 'all' && hasTracks);
  return { kind, showPlaylistSection } as const;
}
