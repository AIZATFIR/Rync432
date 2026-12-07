type DiscoveryTrack = { id?: string; name?: string; title?: string; artist?: string };

export const HOME_DISCOVERY_GENRES = [
  { id: 'for-you', label: 'For you' },
  { id: 'trending', label: 'Trending' },
  { id: 'pop', label: 'Pop' },
  { id: 'k-pop', label: 'K-pop' },
  { id: 'rnb', label: 'R&B' },
  { id: 'indie', label: 'Indie' },
  { id: 'rock', label: 'Rock' },
] as const;

export type HomeDiscoveryGenre = (typeof HOME_DISCOVERY_GENRES)[number]['id'];

const genreMatchers: Record<Exclude<HomeDiscoveryGenre, 'for-you' | 'trending'>, RegExp> = {
  pop: /\b(pop|populer|pop music)\b/i,
  'k-pop': /\b(k-?pop|korean|blackpink|bts|illit|aespa|newjeans|twice)\b/i,
  rnb: /\b(r&b|rnb|soul|rhythm and blues)\b/i,
  indie: /\b(indie|independent|alternative)\b/i,
  rock: /\b(rock|metal|punk|guitar)\b/i,
};

const genericArtists = /^(youtube|unknown(?: artist)?|file audio|various artists|demo|rync synth lab)$/i;
const nonTasteTitleWords = new Set([
  'official', 'music', 'video', 'audio', 'lyrics', 'lyric', 'visualizer', 'remaster', 'remastered',
  'version', 'feat', 'ft', 'hd', '4k', 'live', 'song', 'full', 'topic', 'the', 'a', 'an', 'of', 'and',
]);

function titleWords(track: DiscoveryTrack): string[] {
  const title = String(track.name || track.title || '').replace(/\.[a-z0-9]{2,5}$/i, '');
  return [...new Set(title.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [])]
    .filter(word => word.length > 2 && !nonTasteTitleWords.has(word));
}

function interleaveArtists<T extends DiscoveryTrack>(tracks: T[]): T[] {
  const remaining = [...tracks];
  const recommendations: T[] = [];
  let previousArtist = '';
  while (remaining.length) {
    const nextIndex = remaining.findIndex(track => {
      const artist = String(track.artist || '').trim().toLocaleLowerCase();
      return !artist || artist !== previousArtist;
    });
    const [next] = remaining.splice(nextIndex < 0 ? 0 : nextIndex, 1);
    recommendations.push(next);
    previousArtist = String(next.artist || '').trim().toLocaleLowerCase();
  }
  return recommendations;
}

function addArtistSignals(scores: Map<string, number>, tracks: DiscoveryTrack[], weight: number) {
  tracks.slice(0, 12).forEach((track, index) => {
    const artist = String(track?.artist || '').trim().toLocaleLowerCase();
    if (!artist || genericArtists.test(artist)) return;
    scores.set(artist, (scores.get(artist) || 0) + weight / (index + 1));
  });
}

export function hasHomeTasteSignals(favorites: DiscoveryTrack[], recent: DiscoveryTrack[]) {
  return [...favorites, ...recent].some(track => {
    const artist = String(track?.artist || '').trim();
    return Boolean(artist) && !genericArtists.test(artist);
  });
}

export function buildHomeRecommendations<T extends DiscoveryTrack>(
  chart: T[],
  favorites: DiscoveryTrack[],
  recent: DiscoveryTrack[],
  genre: HomeDiscoveryGenre,
): T[] {
  const seen = new Set<string>();
  const uniqueChart = chart.filter(track => {
    const title = String(track.name || track.title || '').trim().toLocaleLowerCase();
    const artist = String(track.artist || '').trim().toLocaleLowerCase();
    const identity = String(track.id || `${title}\u0000${artist}`);
    if (!identity || seen.has(identity)) return false;
    seen.add(identity);
    const metadataIdentity = `${title}\u0000${artist}`;
    if (!title || seen.has(metadataIdentity)) return false;
    seen.add(metadataIdentity);
    return true;
  });
  if (genre === 'trending') return uniqueChart;
  const matching = genre === 'for-you'
    ? uniqueChart
    : uniqueChart.filter(track => genreMatchers[genre].test(`${track.name || track.title || ''} ${track.artist || ''}`));
  if (genre !== 'for-you' || !hasHomeTasteSignals(favorites, recent)) return interleaveArtists(matching);

  const scores = new Map<string, number>();
  addArtistSignals(scores, favorites, 3);
  addArtistSignals(scores, recent, 2);
  const titleSignals = new Map<string, number>();
  for (const [tracks, weight] of [[favorites, 2], [recent, 1]] as const) {
    tracks.slice(0, 12).forEach((track, index) => {
      for (const word of titleWords(track)) {
        titleSignals.set(word, (titleSignals.get(word) || 0) + weight / (index + 1));
      }
    });
  }
  const ranked = matching
    .map((track, index) => ({
      track,
      index,
      score: (scores.get(String(track.artist || '').trim().toLocaleLowerCase()) || 0)
        + titleWords(track).reduce((score, word) => score + (titleSignals.get(word) || 0), 0),
    }))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map(entry => entry.track);
  return interleaveArtists(ranked);
}
