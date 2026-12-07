import { describe, expect, it } from 'vitest';
import { getPlaylistArtwork } from '../frontend/src/lib/playlistArtwork.ts';

describe('playlist artwork', () => {
  it('uses distinct real covers and skips tracks without artwork', () => {
    expect(getPlaylistArtwork([
      { id: 'one', thumbnail: '/one.jpg' },
      { id: 'no-cover' },
      { id: 'duplicate', thumbnail: '/one.jpg' },
      { id: 'two', thumbnail: '/two.jpg' },
    ])).toEqual(['/one.jpg', '/two.jpg']);
  });

  it('caps the collage at four covers and handles an empty playlist', () => {
    expect(getPlaylistArtwork(Array.from({ length: 6 }, (_, index) => ({ thumbnail: `/cover-${index}.jpg` }))))
      .toEqual(['/cover-0.jpg', '/cover-1.jpg', '/cover-2.jpg', '/cover-3.jpg']);
    expect(getPlaylistArtwork([])).toEqual([]);
  });
});
