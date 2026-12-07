import { afterEach, describe, expect, it, vi } from 'vitest';
import { Visualizer } from '../public/js/ui/Visualizer.js';

afterEach(() => vi.unstubAllGlobals());

describe('Visualizer playback lifecycle', () => {
  it('draws with the active monochrome Rync palette instead of legacy green', () => {
    const stops = [];
    let currentStroke = '';
    const strokeStyles = [];
    const ctx = {
      clearRect() {},
      createLinearGradient: () => ({ addColorStop: (position, color) => stops.push([position, color]) }),
      set strokeStyle(value) { currentStroke = value; },
      get strokeStyle() { return currentStroke; },
      beginPath() {}, moveTo() {}, lineTo() {}, stroke() { strokeStyles.push(currentStroke); }, fill() {}, roundRect() {}, fillRect() {}
    };
    const canvas = { width: 300, height: 90, getContext: () => ctx, getBoundingClientRect: () => ({ width: 300, height: 90 }) };
    vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener: vi.fn() });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: name => ({
      '--rync-rock-blue': '#9eb1cd', '--rync-accent': '#d8d8d8', '--visualizer-edge': '#101318', '--visualizer-baseline': 'rgba(255, 255, 255, 0.05)'
    })[name] || '' }));
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    const visualizer = new Visualizer(canvas, { isPlaying: true, getFrequencyData: data => data.fill(180) });

    visualizer.start();

    expect(stops).toContainEqual([0, '#9eb1cd']);
    expect(stops).toContainEqual([0.6, '#d8d8d8']);
    expect(stops).toContainEqual([1, '#101318']);
    expect(strokeStyles).toContain('#d8d8d8');
    expect(stops.some(([, color]) => /green|#a9c63b/i.test(color))).toBe(false);
  });

  it('does not animate while paused and clears the frame when playback stops', () => {
    const ctx = {
      clearRect: vi.fn(),
      getImageData: vi.fn(),
      createLinearGradient: vi.fn(() => ({ addColorStop() {} })),
      beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {}, roundRect() {}, fillRect() {}
    };
    const canvas = { width: 300, height: 90, getContext: () => ctx, getBoundingClientRect: () => ({ width: 300, height: 90 }) };
    const audio = { isPlaying: false, getFrequencyData: vi.fn() };
    const requestFrame = vi.fn(() => 7);
    const cancelFrame = vi.fn();
    vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener: vi.fn() });
    vi.stubGlobal('requestAnimationFrame', requestFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);

    const visualizer = new Visualizer(canvas, audio);
    visualizer.start();
    expect(requestFrame).not.toHaveBeenCalled();
    expect(audio.getFrequencyData).not.toHaveBeenCalled();

    audio.isPlaying = true;
    visualizer.start();
    expect(requestFrame).toHaveBeenCalledOnce();
    expect(audio.getFrequencyData).toHaveBeenCalledOnce();

    visualizer.stop();
    expect(cancelFrame).toHaveBeenCalledWith(7);
    expect(ctx.clearRect).toHaveBeenCalled();
  });
});
