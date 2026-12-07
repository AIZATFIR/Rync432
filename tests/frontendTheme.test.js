import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../frontend/src/index.css', import.meta.url), 'utf8');
const themeBlock = selector => css.match(new RegExp(`${selector}\\s*\\{([^}]+)\\}`))?.[1] || '';

describe('Rync frontend palette tokens', () => {
  it('names the Rock Blue and Venice Blue roles in dark and light themes', () => {
    const dark = themeBlock(':root');
    const light = themeBlock(':root\\[data-theme="light"\\]');
    expect(dark).toMatch(/--rock-blue:\s*#[\da-f]{6}/i);
    expect(dark).toMatch(/--venice-blue:\s*#[\da-f]{6}/i);
    expect(dark).toMatch(/--blue:\s*var\(--rock-blue\)/);
    expect(dark).toMatch(/--blue-deep:\s*var\(--venice-blue\)/);
    expect(light).toMatch(/--rock-blue:\s*#[\da-f]{6}/i);
    expect(light).toMatch(/--venice-blue:\s*#[\da-f]{6}/i);
  });

  it('does not add green or glow treatments to the active frontend theme', () => {
    expect(css).not.toMatch(/--(?:green|lime|success-green)\s*:/i);
    expect(css).not.toMatch(/\bbox-shadow:\s*[^;]*\b(?:green|lime)\b/i);
  });
});

function luminance(hex) {
  const channels = hex.match(/[\da-f]{2}/gi).map(value => parseInt(value, 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function ratio(a, b) {
  const values = [luminance(a), luminance(b)].sort((left, right) => right - left);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

function tokens(block) {
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[\da-f]{6})/gi)].map(([, name, value]) => [name, value]));
}

describe('Rync text contrast', () => {
  it('keeps normal text tokens AA against each theme canvas', () => {
    const dark = tokens(themeBlock(':root'));
    const light = tokens(themeBlock(':root\\[data-theme="light"\\]'));
    for (const theme of [dark, light]) {
      for (const key of ['foreground', 'secondary', 'muted', 'quiet']) {
        expect(ratio(theme[key], theme.background), `${key} on ${theme.background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
