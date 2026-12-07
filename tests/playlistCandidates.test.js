import { describe, expect, it } from 'vitest';
import { buildPlaylistCandidates } from '../frontend/src/lib/playlistCandidates.ts';

describe('playlist track candidates', () => {
  it('combines liked, recent, and local tracks without duplicates', () => {
    const liked = { id: 'track-a', name: 'A' };
    const recentDuplicate = { id: 'track-a', name: 'A again' };
    const recent = { id: 'track-b', name: 'B' };
    const local = { id: 'track-c', name: 'C' };
    expect(buildPlaylistCandidates([[liked], [recentDuplicate, recent], [local]]))
      .toEqual([liked, recent, local]);
  });

  it('excludes tracks already in the selected playlist by source identity', () => {
    const alreadyAdded = { id: 'yt_track-a', sourceId: 'track-a', name: 'A' };
    const duplicate = { id: 'track-a', sourceId: 'track-a', name: 'A copy' };
    const next = { id: 'track-b', sourceId: 'track-b', name: 'B' };
    expect(buildPlaylistCandidates([[duplicate, next]], [alreadyAdded])).toEqual([next]);
  });
});
