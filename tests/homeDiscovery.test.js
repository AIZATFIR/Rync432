import { describe, expect, it } from 'vitest';
import { buildHomeRecommendations, hasHomeTasteSignals } from '../frontend/src/lib/homeDiscovery.ts';

const chart = [
  { id: 'chart-1', name: 'Rock anthem', artist: 'North Channel' },
  { id: 'chart-2', name: 'Late night', artist: 'Artist B' },
  { id: 'chart-3', name: 'K-pop single', artist: 'Seoul Group' },
  { id: 'chart-4', name: 'Quiet song', artist: 'Artist C' }
];

describe('Home discovery', () => {
  it('keeps official chart order for a new listener without taste signals', () => {
    expect(buildHomeRecommendations(chart, [], [], 'for-you').map(track => track.id))
      .toEqual(['chart-1', 'chart-2', 'chart-3', 'chart-4']);
    expect(hasHomeTasteSignals([], [])).toBe(false);
  });

  it('does not treat generic local upload labels as listening taste', () => {
    const uploads = [{ id: 'upload-1', name: 'voice memo.mp3', artist: 'File Audio' }];
    expect(hasHomeTasteSignals(uploads, [])).toBe(false);
    expect(buildHomeRecommendations(chart, uploads, [], 'for-you').map(track => track.id))
      .toEqual(['chart-1', 'chart-2', 'chart-3', 'chart-4']);
  });

  it('ranks chart items using liked and recent artists while preserving tie order', () => {
    const favorites = [{ id: 'liked', name: 'Favorite', artist: 'Artist C' }];
    const recent = [{ id: 'recent', name: 'Played', artist: 'Artist B' }];
    expect(buildHomeRecommendations(chart, favorites, recent, 'for-you').map(track => track.id))
      .toEqual(['chart-4', 'chart-2', 'chart-1', 'chart-3']);
    expect(hasHomeTasteSignals(favorites, recent)).toBe(true);
  });

  it('uses meaningful liked and recently played title words to rank related chart tracks', () => {
    const favorites = [{ id: 'liked', name: 'Midnight Train', artist: 'North Channel' }];
    const chart = [
      { id: 'unrelated', name: 'Summer Rain', artist: 'Artist B' },
      { id: 'related', name: 'Night Train', artist: 'Artist C' },
      { id: 'noise', name: 'Official Music Video', artist: 'Artist D' },
    ];

    expect(buildHomeRecommendations(chart, favorites, [], 'for-you').map(track => track.id))
      .toEqual(['related', 'unrelated', 'noise']);
  });

  it('filters official chart entries by selected music category and keeps Trending unfiltered', () => {
    expect(buildHomeRecommendations(chart, [], [], 'k-pop').map(track => track.id)).toEqual(['chart-3']);
    expect(buildHomeRecommendations(chart, [], [], 'rock').map(track => track.id)).toEqual(['chart-1']);
    expect(buildHomeRecommendations(chart, [], [], 'trending').map(track => track.id))
      .toEqual(['chart-1', 'chart-2', 'chart-3', 'chart-4']);
  });

  it('deduplicates chart entries and interleaves artists without losing taste ranking', () => {
    const mixedChart = [
      { id: 'liked-1', name: 'First song', artist: 'Artist A' },
      { id: 'liked-2', name: 'Second song', artist: 'Artist A' },
      { id: 'other-1', name: 'Other artist', artist: 'Artist B' },
      { id: 'liked-1-copy', name: 'First song', artist: 'Artist A' },
      { id: 'other-2', name: 'Another artist', artist: 'Artist C' },
    ];
    const liked = [{ id: 'favorite', name: 'Saved', artist: 'Artist A' }];

    expect(buildHomeRecommendations(mixedChart, liked, [], 'for-you').map(track => track.id))
      .toEqual(['liked-1', 'other-1', 'liked-2', 'other-2']);
    expect(buildHomeRecommendations(mixedChart, [], [], 'for-you').map(track => track.id))
      .toEqual(['liked-1', 'other-1', 'liked-2', 'other-2']);
  });
});
