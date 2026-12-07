export type HomeChartState = 'idle' | 'loading' | 'ready' | 'empty' | 'error';

export function shouldShowLibraryStartPrompt(hasPersonalLibrary: boolean, chartState: HomeChartState) {
  return !hasPersonalLibrary && (chartState === 'empty' || chartState === 'error');
}
