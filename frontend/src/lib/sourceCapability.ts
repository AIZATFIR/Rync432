export type TrackCapability = 'solo' | 'room-audio' | 'metadata-only' | 'unsupported';

export type TrackSource = {
  sourceType?: string;
  audioUrl?: string;
  capability?: string;
};

export type TrackCapabilityContext = {
  roomShared?: boolean;
};

export function getTrackCapability(track: TrackSource, context: TrackCapabilityContext = {}): TrackCapability {
  if (track.sourceType === 'youtube' || track.capability === 'metadata-only') return 'metadata-only';
  if (track.capability === 'unsupported') return 'unsupported';
  if (track.sourceType === 'local-file') {
    return context.roomShared || track.capability === 'room-audio' ? 'room-audio' : 'solo';
  }
  if (track.capability === 'solo' || track.capability === 'room-audio') return track.capability;
  if (track.audioUrl) return 'room-audio';
  return 'unsupported';
}
