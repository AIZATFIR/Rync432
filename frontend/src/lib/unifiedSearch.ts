import { getTrackCapability } from './sourceCapability';

export type SearchableTrack = {
  id: string;
  name: string;
  artist?: string;
  sourceId?: string;
  sourceType?: string;
  audioUrl?: string;
  capability?: string;
  [key: string]: unknown;
};

export type UnifiedSearchTrack<T extends SearchableTrack> = T & {
  searchOrigin: 'library' | 'discovery';
  capability?: string;
};

const identityOf = (track: SearchableTrack) => track.sourceId || track.id;
const searchableText = (track: SearchableTrack) => `${track.name} ${track.artist || ''}`.toLocaleLowerCase();
const isPlayableLibraryTrack = (track: SearchableTrack) => {
  const capability = getTrackCapability(track);
  return capability === 'solo' || capability === 'room-audio';
};

export function buildUnifiedSearchResults<T extends SearchableTrack>(
  query: string,
  librarySources: T[][],
  discoveryTracks: T[],
): UnifiedSearchTrack<T>[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return [];

  const seen = new Set<string>();
  const results: UnifiedSearchTrack<T>[] = [];

  for (const track of librarySources.flat()) {
    const identity = identityOf(track);
    if (!identity || seen.has(identity) || !isPlayableLibraryTrack(track) || !searchableText(track).includes(normalizedQuery)) continue;
    seen.add(identity);
    results.push({
      ...track,
      searchOrigin: 'library',
      capability: getTrackCapability(track),
    });
  }

  for (const track of discoveryTracks) {
    const identity = identityOf(track);
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    results.push({ ...track, searchOrigin: 'discovery', capability: 'metadata-only' });
  }

  return results;
}
