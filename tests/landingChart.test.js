import { describe, expect, it } from 'vitest';
import { mapLandingChart } from '../frontend/src/lib/landingChart.ts';

describe('landing music discovery', () => {
  it('maps real chart metadata without implying it can play inside Rync', () => {
    expect(mapLandingChart({ results: [{
      id: 'abcdefghijk', title: 'Night Train', channel: 'North Channel', duration: 193,
      thumbnail: 'https://img.youtube.com/cover.jpg', url: 'https://untrusted.example/item',
    }] })).toEqual([{
      id: 'yt_abcdefghijk', sourceId: 'abcdefghijk', name: 'Night Train', artist: 'North Channel',
      duration: 193, thumbnail: 'https://img.youtube.com/cover.jpg',
      sourceUrl: 'https://www.youtube.com/watch?v=abcdefghijk', sourceType: 'youtube', capability: 'metadata-only',
    }]);
  });

  it('drops malformed and duplicate chart entries and unsafe artwork URLs', () => {
    expect(mapLandingChart({ results: [
      { id: 'abcdefghijk', title: 'First', thumbnail: 'javascript:alert(1)' },
      { id: 'abcdefghijk', title: 'Duplicate' },
      { id: 'short', title: 'Malformed' },
    ] })).toMatchObject([{ name: 'First', thumbnail: '', sourceUrl: 'https://www.youtube.com/watch?v=abcdefghijk' }]);
    expect(mapLandingChart({ results: 'invalid' })).toEqual([]);
  });
});
