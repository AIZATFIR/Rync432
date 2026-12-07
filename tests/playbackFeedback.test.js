import { describe, expect, it } from 'vitest';
import { getRoomPlaybackFeedback } from '../frontend/src/lib/playbackFeedback.ts';

describe('room playback feedback', () => {
  it('distinguishes a guest request from confirmed host playback', () => {
    expect(getRoomPlaybackFeedback('requested', 'Blue Hour'))
      .toEqual({ kind: 'success', message: 'Asked the host to play Blue Hour.' });
    expect(getRoomPlaybackFeedback('started', 'Blue Hour'))
      .toEqual({ kind: 'success', message: 'Starting Blue Hour in the room.' });
  });

  it('explains when the source is not ready or the room rejected the command', () => {
    expect(getRoomPlaybackFeedback('not-ready', 'Blue Hour').kind).toBe('error');
    expect(getRoomPlaybackFeedback('request-rejected', 'Blue Hour').message)
      .toContain('could not send a request');
  });
});
