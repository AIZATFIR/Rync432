import { describe, expect, it } from 'vitest';
import { buildRoomInviteUrl } from '../frontend/src/lib/roomInvite.ts';

describe('room invite URL', () => {
  it('uses the current origin and adds only the validated room code', () => {
    expect(buildRoomInviteUrl('https://rync.example/player?tab=room#top', 'A1B2'))
      .toBe('https://rync.example/player?room=A1B2#top');
  });

  it('rejects invalid room codes instead of generating misleading invite links', () => {
    expect(() => buildRoomInviteUrl('https://rync.example/', 'bad code')).toThrow('Invalid room code');
  });
});
