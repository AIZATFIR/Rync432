export class Visualizer {
  constructor(canvasElement, audioEngine) {
    this.canvas = canvasElement;
    this.ctx = canvasElement.getContext('2d');
    this.audioEngine = audioEngine;
    this.animationId = null;
    this.freqData = new Uint8Array(128);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = rect.width * (window.devicePixelRatio || 1) || 600;
    this.canvas.height = rect.height * (window.devicePixelRatio || 1) || 140;
  }

  start() {
    if (this.animationId) return;
    this.render();
  }

  stop() {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  render() {
    const width = this.canvas.width;
    const height = this.canvas.height;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, width, height);

    const isPlaying = this.audioEngine && this.audioEngine.isPlaying;
    if (!isPlaying) {
      this.animationId = null;
      return;
    }
    this.animationId = requestAnimationFrame(() => this.render());
    this.audioEngine.getFrequencyData(this.freqData);

    const rootStyle = typeof globalThis.getComputedStyle === 'function' && globalThis.document?.documentElement
      ? globalThis.getComputedStyle(globalThis.document.documentElement)
      : null;
    const color = (name, fallback) => rootStyle?.getPropertyValue(name).trim() || fallback;
    const rockBlue = color('--rync-rock-blue', '#9eb1cd');
    const accent = color('--rync-accent', '#055989');
    const visualizerEdge = color('--visualizer-edge', '#101318');

    // 1. Center subtle baseline
    ctx.strokeStyle = color('--visualizer-baseline', 'rgba(247, 249, 252, 0.08)');
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    // 2. Rync blue frequency spectrum bars
    const barCount = 54;
    const barWidth = (width / barCount) * 0.65;
    const gap = (width / barCount) * 0.35;

    for (let i = 0; i < barCount; i++) {
      const dataIndex = Math.floor((i / barCount) * (this.freqData.length * 0.7));
      const value = this.freqData[dataIndex] || 0;
      const percent = value / 255;
      const barHeight = Math.max(3, percent * (height * 0.82));

      const x = i * (barWidth + gap) + gap / 2;
      const y = height - barHeight;

      // Blue-to-dark gradient ties the spectrum to the active theme.
      const gradient = ctx.createLinearGradient(0, y, 0, height);
      gradient.addColorStop(0, rockBlue);
      gradient.addColorStop(0.6, accent);
      gradient.addColorStop(1, visualizerEdge);

      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, [3, 3, 0, 0]);
      ctx.fill();

      // Top glowing dot
      if (percent > 0.35) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y - 2, barWidth, 2);
      }
    }

    // 3. Central Harmonic Phase Line
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();

    const sliceWidth = width / barCount;
    let waveX = 0;

    for (let i = 0; i < barCount; i++) {
      const val = this.freqData[i] / 255.0;
      const waveY = (height / 2) - (val * (height * 0.38) * Math.sin(i * 0.25));

      if (i === 0) {
        ctx.moveTo(waveX, waveY);
      } else {
        ctx.lineTo(waveX, waveY);
      }
      waveX += sliceWidth;
    }
    ctx.stroke();
  }
}
