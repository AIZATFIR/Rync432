type PlaylistArtworkTrack = { thumbnail?: unknown };

export function getPlaylistArtwork(tracks: PlaylistArtworkTrack[] = [], limit = 4): string[] {
  const covers: string[] = [];
  for (const track of tracks) {
    const thumbnail = typeof track.thumbnail === 'string' ? track.thumbnail.trim() : '';
    if (thumbnail && !covers.includes(thumbnail)) covers.push(thumbnail);
    if (covers.length >= limit) break;
  }
  return covers;
}
