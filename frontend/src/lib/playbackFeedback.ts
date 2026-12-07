export type PlaybackFeedback = { kind: 'success' | 'error'; message: string };

export function getRoomPlaybackFeedback(outcome: 'requested' | 'started' | 'not-ready' | 'request-rejected', trackName: string): PlaybackFeedback {
  if (outcome === 'requested') return { kind: 'success', message: `Asked the host to play ${trackName}.` };
  if (outcome === 'started') return { kind: 'success', message: `Starting ${trackName} in the room.` };
  if (outcome === 'not-ready') return { kind: 'error', message: `${trackName} is not ready on the host yet. Try again when the room is ready.` };
  return { kind: 'error', message: `The room could not send a request to play ${trackName}.` };
}
