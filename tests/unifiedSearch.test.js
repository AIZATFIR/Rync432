import { describe, expect, it } from 'vitest';
import { buildUnifiedSearchResults } from '../frontend/src/lib/unifiedSearch.ts';

describe('unified music search', () => {
  const local = [
    { id: 'file-1', name: 'Blue in Green', artist: 'Miles Davis', sourceType: 'local-file' },
    { id: 'url-1', name: 'Blue Train', artist: 'John Coltrane', sourceType: 'direct-url', audioUrl: 'https://audio.test/blue-train.mp3' },
    { id: 'file-2', name: 'Red Garland', artist: 'Blue Note', sourceType: 'local-file' },
  ];

  it('returns local playable matches immediately and filters by title or artist', () => {
    expect(buildUnifiedSearchResults('blue', [local], [])).toMatchObject([
      { id: 'file-1', searchOrigin: 'library' },
      { id: 'url-1', searchOrigin: 'library' },
      { id: 'file-2', searchOrigin: 'library' },
    ]);
    expect(buildUnifiedSearchResults('miles', [local], [])).toHaveLength(1);
  });

  it('keeps local playable results first and deduplicates provider metadata by source identity', () => {
    const provider = [
      { id: 'yt_file-1', sourceId: 'file-1', name: 'Blue in Green', sourceType: 'youtube' },
      { id: 'yt-a', sourceId: 'youtube-a', name: 'Blue Bossa', sourceType: 'youtube' },
    ];
    expect(buildUnifiedSearchResults('blue', [local], provider)).toMatchObject([
      { id: 'file-1', searchOrigin: 'library' },
      { id: 'url-1', searchOrigin: 'library' },
      { id: 'file-2', searchOrigin: 'library' },
      { id: 'yt-a', searchOrigin: 'discovery', capability: 'metadata-only' },
    ]);
  });

  it('does not put non-playable personal metadata ahead of discovery results', () => {
    const personalMetadata = { id: 'saved-yt', name: 'Blue Moon', sourceType: 'youtube', sourceId: 'youtube-a' };
    const provider = { id: 'yt-a', name: 'Blue Moon', sourceType: 'youtube', sourceId: 'youtube-a' };
    expect(buildUnifiedSearchResults('blue', [[personalMetadata]], [provider])).toMatchObject([
      { id: 'yt-a', searchOrigin: 'discovery', capability: 'metadata-only' },
    ]);
  });
});
