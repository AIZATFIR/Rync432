export async function decodeRoomAudio(audioEngine, cloudMesh, payload) {
  const rawBuffer = payload?.arrayBuffer || payload;
  const trackName = payload?.trackName || payload?.name || 'Shared Track';
  const buffer = await audioEngine.loadAudioFromArrayBuffer(rawBuffer, trackName, payload?.trackId || null);
  const currentTrack = cloudMesh.lastKnownTrack;
  const audioRoute = cloudMesh.audioRouteByTrack?.get(payload?.trackId) || 'cache';
  cloudMesh.broadcastReadiness('READY', payload?.trackId || currentTrack?.id || '', audioRoute);
  return buffer;
}
