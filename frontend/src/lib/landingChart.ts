export type LandingChartTrack = {
  id: string;
  sourceId: string;
  name: string;
  artist: string;
  duration: number;
  thumbnail: string;
  sourceUrl: string;
  sourceType: 'youtube';
  capability: 'metadata-only';
};

export function mapLandingChart(payload: unknown): LandingChartTrack[] {
  if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { results?: unknown }).results)) return [];
  const seen = new Set<string>();
  return (payload as { results: unknown[] }).results.flatMap(entry => {
    if (!entry || typeof entry !== 'object') return [];
    const item = entry as Record<string, unknown>;
    const sourceId = typeof item.id === 'string' ? item.id : '';
    const name = typeof item.title === 'string' ? item.title.trim() : '';
    if (!/^[A-Za-z0-9_-]{11}$/.test(sourceId) || !name || seen.has(sourceId)) return [];
    seen.add(sourceId);
    const thumbnail = typeof item.thumbnail === 'string' && /^https:\/\//i.test(item.thumbnail) ? item.thumbnail : '';
    return [{
      id: `yt_${sourceId}`,
      sourceId,
      name,
      artist: typeof item.channel === 'string' ? item.channel.trim() : '',
      duration: typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0 ? item.duration : 0,
      thumbnail,
      sourceUrl: `https://www.youtube.com/watch?v=${sourceId}`,
      sourceType: 'youtube' as const,
      capability: 'metadata-only' as const,
    }];
  });
}
