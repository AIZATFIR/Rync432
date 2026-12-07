import { describe, expect, it, vi } from 'vitest';
import { decodeRoomAudio } from '../public/js/audio/roomAudioReadiness.js';

describe('room audio readiness', () => {
  it('announces READY only after Web Audio decoding completes', async () => {
    let finishDecode;
    const audioBuffer = { duration: 12 };
    const audioEngine = {
      loadAudioFromArrayBuffer: vi.fn(() => new Promise(resolve => { finishDecode = resolve; }))
    };
    const cloudMesh = {
      lastKnownTrack: { id: 'track-1' },
      audioRouteByTrack: new Map([['track-1', 'p2p']]),
      broadcastReadiness: vi.fn()
    };

    const decoding = decodeRoomAudio(audioEngine, cloudMesh, { arrayBuffer: new ArrayBuffer(4), trackName: 'Track', trackId: 'track-1' });
    expect(audioEngine.loadAudioFromArrayBuffer).toHaveBeenCalledOnce();
    expect(cloudMesh.broadcastReadiness).not.toHaveBeenCalled();

    finishDecode(audioBuffer);
    await expect(decoding).resolves.toBe(audioBuffer);
    expect(cloudMesh.broadcastReadiness).toHaveBeenCalledWith('READY', 'track-1', 'p2p');
  });

  it('does not announce READY when decoding rejects', async () => {
    const cloudMesh = { lastKnownTrack: { id: 'track-2' }, broadcastReadiness: vi.fn() };
    const decoding = decodeRoomAudio({ loadAudioFromArrayBuffer: vi.fn().mockRejectedValue(new Error('decode failed')) }, cloudMesh, { trackId: 'track-2' });

    await expect(decoding).rejects.toThrow('decode failed');
    expect(cloudMesh.broadcastReadiness).not.toHaveBeenCalled();
  });
});
