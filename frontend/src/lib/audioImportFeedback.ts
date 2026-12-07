import type { AudioImportResult } from './legacy';

export function getAudioImportFeedback(results: AudioImportResult[]) {
  const deviceAdded = results.filter(result => result.success && result.scope === 'device').length;
  const roomAdded = results.filter(result => result.success && result.scope === 'room').length;
  const deviceOnly = results.filter(result => result.success && result.scope === 'device-only').length;
  const failed = results.filter(result => !result.success);
  const summaries = [];
  if (deviceAdded) summaries.push(`${deviceAdded} audio file${deviceAdded === 1 ? '' : 's'} added to your library`);
  if (roomAdded) summaries.push(`${roomAdded} audio file${roomAdded === 1 ? '' : 's'} added to the shared room`);
  if (deviceOnly) summaries.push(`${deviceOnly} audio file${deviceOnly === 1 ? '' : 's'} saved on this device; only the host can add audio to the shared room`);
  const errors = failed.map(result => {
    if (!result.saved) return `${result.file}: ${result.error || 'could not be added'}`;
    const nextStep = result.step === 'share' ? 'sync with the room' : result.step === 'play' ? 'start playback' : 'finish importing';
    return `${result.file} was saved on this device, but could not ${nextStep}: ${result.error || 'unknown error'}`;
  });
  const message = [...summaries, ...errors].join('. ') || 'No audio files were added.';
  return { kind: failed.length ? 'error' as const : 'success' as const, message: `${message}.` };
}
