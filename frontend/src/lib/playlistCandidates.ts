export type PlaylistCandidate = { id: string; sourceId?: string };

const identityOf = (track: PlaylistCandidate) => track.sourceId || track.id;

export function buildPlaylistCandidates<T extends PlaylistCandidate>(
  sources: T[][],
  existingTracks: PlaylistCandidate[] = []
): T[] {
  const seen = new Set(existingTracks.map(identityOf));
  const candidates: T[] = [];
  for (const source of sources) {
    for (const track of source) {
      const identity = identityOf(track);
      if (!identity || seen.has(identity)) continue;
      seen.add(identity);
      candidates.push(track);
    }
  }
  return candidates;
}
