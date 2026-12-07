import { describe, expect, it } from 'vitest';
import { getAudioImportFeedback } from '../frontend/src/lib/audioImportFeedback.ts';

describe('audio import feedback', () => {
  it('reports completed imports with the correct singular and plural copy', () => {
    expect(getAudioImportFeedback([{ file: 'one.mp3', success: true, scope: 'device' }]))
      .toEqual({ kind: 'success', message: '1 audio file added to your library.' });
    expect(getAudioImportFeedback([
      { file: 'one.mp3', success: true, scope: 'room' },
      { file: 'two.mp3', success: true, scope: 'room' }
    ])).toEqual({ kind: 'success', message: '2 audio files added to the shared room.' });
  });

  it('distinguishes local-only room imports and saved files whose playback failed', () => {
    expect(getAudioImportFeedback([{ file: 'guest.mp3', success: true, scope: 'device-only' }]))
      .toEqual({ kind: 'success', message: '1 audio file saved on this device; only the host can add audio to the shared room.' });
    expect(getAudioImportFeedback([{ file: 'track.mp3', success: false, saved: true, scope: 'room', step: 'share', error: 'Relay unavailable' }]))
      .toEqual({ kind: 'error', message: 'track.mp3 was saved on this device, but could not sync with the room: Relay unavailable.' });
  });

  it('keeps per-file errors visible when an import only partly succeeds or fully fails', () => {
    expect(getAudioImportFeedback([
      { file: 'good.mp3', success: true, scope: 'device' },
      { file: 'bad.mp3', success: false, saved: false, error: 'Storage full' }
    ])).toEqual({ kind: 'error', message: '1 audio file added to your library. bad.mp3: Storage full.' });
    expect(getAudioImportFeedback([{ file: 'bad.mp3', success: false }]))
      .toEqual({ kind: 'error', message: 'bad.mp3: could not be added.' });
  });
});
