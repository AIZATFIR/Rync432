import { describe, expect, it } from 'vitest';
import { getPeerReadinessForTrack } from '../frontend/src/lib/roomReadiness.ts';

describe('room peer readiness', () => {
  it('does not reuse readiness reported for a different track', () => {
    expect(getPeerReadinessForTrack({ readiness: 'READY', readinessTrackId: 'track-a' }, 'track-b'))
      .toBe('PREPARING');
    expect(getPeerReadinessForTrack({ readiness: 'FAILED', readinessTrackId: 'track-a' }, 'track-b'))
      .toBe('PREPARING');
  });

  it('keeps readiness when it belongs to the current track or empty room', () => {
    expect(getPeerReadinessForTrack({ readiness: 'READY', readinessTrackId: 'track-a' }, 'track-a'))
      .toBe('READY');
    expect(getPeerReadinessForTrack({ readiness: 'READY', readinessTrackId: '' }, null))
      .toBe('READY');
    expect(getPeerReadinessForTrack({ readiness: 'PREPARING', readinessTrackId: 'track-a' }, 'track-a'))
      .toBe('PREPARING');
  });
});
