type PeerReadiness = {
  readiness?: string;
  readinessTrackId?: string;
};

export function getPeerReadinessForTrack(peer: PeerReadiness, currentTrackId?: string | null): string {
  const readiness = peer.readiness || 'PREPARING';
  if (!currentTrackId) return readiness === 'READY' && !peer.readinessTrackId ? 'READY' : 'PREPARING';
  if (peer.readinessTrackId !== currentTrackId) return 'PREPARING';
  return readiness;
}
