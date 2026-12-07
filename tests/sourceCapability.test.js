import { describe, expect, it } from 'vitest';
import { getTrackCapability } from '../frontend/src/lib/sourceCapability.ts';

describe('track playback capability', () => {
  it('keeps provider metadata out of audio playback even if it has a watch URL', () => {
    expect(getTrackCapability({ sourceType: 'youtube', sourceUrl: 'https://youtube.com/watch?v=abc' })).toBe('metadata-only');
  });

  it('classifies device files as solo and direct audio streams as room audio', () => {
    expect(getTrackCapability({ sourceType: 'local-file' })).toBe('solo');
    expect(getTrackCapability({ sourceType: 'direct-url', audioUrl: 'https://audio.test/track.mp3' })).toBe('room-audio');
  });

  it('rejects unresolved or explicitly unsupported tracks', () => {
    expect(getTrackCapability({ sourceType: 'direct-url' })).toBe('unsupported');
    expect(getTrackCapability({ sourceType: 'direct-url', audioUrl: 'https://audio.test/track.mp3', capability: 'unsupported' })).toBe('unsupported');
  });
});

it('treats server-authoritative local files as room audio only inside the shared room queue', () => {
  expect(getTrackCapability({ sourceType: 'local-file' }, { roomShared: true })).toBe('room-audio');
  expect(getTrackCapability({ sourceType: 'local-file' }, { roomShared: false })).toBe('solo');
});
