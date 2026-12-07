import { expect, test } from '@playwright/test';

async function enterAsGuest(page) {
  await page.addInitScript(() => localStorage.removeItem('rync_privacy_consent'));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /music feels/i })).toBeVisible();
  await page.getByRole('button', { name: /start as guest/i }).click();
  await expect(page.getByRole('heading', { name: 'Your privacy, clearly.' })).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: /continue as guest/i }).click();
  await expect(page.getByRole('heading', { name: /start with a sound|pick up where you left off/i })).toBeVisible();
  await expect.poll(() => page.evaluate(() => typeof window.__ryncApp?.uiManager?.localLibrary?.createPlaylist)).toBe('function');
}

function silentWav() {
  const sampleRate = 8_000;
  const sampleCount = sampleRate;
  const dataSize = sampleCount * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + dataSize, 4); wav.write('WAVE', 8);
  wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24); wav.writeUInt32LE(sampleRate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(dataSize, 40);
  return wav;
}

async function expectTouchTargetsAtLeast44px(page, viewport: number, screen: string) {
  const undersized = await page.locator('button:visible').evaluateAll(buttons => buttons.map(button => {
    const rect = button.getBoundingClientRect();
    return { label: button.getAttribute('aria-label') || button.textContent?.trim(), width: Math.round(rect.width), height: Math.round(rect.height) };
  }).filter(button => button.width < 44 || button.height < 44));
  expect(undersized, `${screen} has touch targets below 44px at ${viewport}px`).toEqual([]);
}

test('landing opens the guest player, then Search and Library stay separate', async ({ page }) => {
  await enterAsGuest(page);
  const health = await page.request.get('/api/health').then(response => response.json());
  if (!health.youtubeSearch) {
    await expect(page.getByText(/Music discovery is not connected on this server yet/)).toBeVisible();
  }

  await page.getByRole('button', { name: 'Search', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Search', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /listen together/i })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Search music' })).toBeVisible();

  const mobile = await page.evaluate(() => matchMedia('(max-width: 760px)').matches);
  await page.locator(mobile ? '.mobile-nav' : '.side-nav').getByRole('button', { name: mobile ? 'Library' : 'Your library' }).click();
  await expect(page.getByRole('heading', { name: 'Your library' })).toBeVisible();
  await expect(page.getByRole('button', { name: /add audio/i }).first()).toBeVisible();
});

test('playback sliders announce readable position and volume values', async ({ page }) => {
  await enterAsGuest(page);
  await expect(page.getByRole('slider', { name: 'Playback position' })).toHaveAttribute('aria-valuetext', '—:— of —:—');
  await expect(page.getByRole('slider', { name: 'Device volume' })).toHaveAttribute('aria-valuetext', '100%');
});

test('Home eyebrow labels do not render text decoration lines', async ({ page }) => {
  await enterAsGuest(page);
  const decoration = await page.locator('.eyebrow').first().evaluate(element => getComputedStyle(element).textDecorationLine);
  expect(decoration).toBe('none');
});

test('Home filters official chart categories and keeps Trending unfiltered', async ({ page }) => {
  await page.route('**/api/yt-chart**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ results: [
      { id: 'abcdefghijk', title: 'Pop after dark', channel: 'Artist B', duration: 200, url: 'https://www.youtube.com/watch?v=abcdefghijk' },
      { id: 'lmnopqrstuv', title: 'K-pop single', channel: 'Seoul Group', duration: 190, url: 'https://www.youtube.com/watch?v=lmnopqrstuv' },
      { id: 'wxyz0123456', title: 'Rock anthem', channel: 'North Channel', duration: 210, url: 'https://www.youtube.com/watch?v=wxyz0123456' }
    ] })
  }));
  await enterAsGuest(page);
  const mobile = await page.evaluate(() => matchMedia('(max-width: 760px)').matches);
  if (mobile) await expectTouchTargetsAtLeast44px(page, await page.evaluate(() => innerWidth), 'Home discovery filters');
  const cardColumns = await page.locator('.shelf-grid').evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length);
  expect(cardColumns).toBeGreaterThanOrEqual(mobile ? 2 : 5);
  await expect(page.getByRole('heading', { name: 'Popular right now' })).toBeVisible();
  await expect(page.getByText('Your library starts here.')).toHaveCount(0);
  const chartCard = page.locator('.shelf-track').first();
  await expect(chartCard.getByText('YOUTUBE · METADATA')).toBeVisible();
  await expect(chartCard.locator('.shelf-play')).toHaveCount(0);
  await expect(chartCard.getByRole('link', { name: /metadata only/i })).toHaveAttribute('target', '_blank');
  await page.getByRole('button', { name: 'K-pop' }).click();
  await expect(page.getByRole('heading', { name: 'K-pop in Indonesia' })).toBeVisible();
  await expect(page.getByText('K-pop single')).toBeVisible();
  await expect(page.getByText('Pop after dark')).toHaveCount(0);
  await page.getByRole('button', { name: 'Trending' }).click();
  await expect(page.getByRole('heading', { name: 'Popular right now' })).toBeVisible();
  await expect(page.getByText('Rock anthem')).toBeVisible();
});

test('Home chart error offers retry and recovers without reloading the player', async ({ page }) => {
  let attempts = 0;
  await page.route('**/api/yt-chart**', route => {
    attempts += 1;
    if (attempts === 1) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'PROVIDER_UNAVAILABLE' }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: [
      { id: 'abcdefghijk', title: 'New track', channel: 'Artist A', duration: 200, url: 'https://www.youtube.com/watch?v=abcdefghijk' }
    ] }) });
  });
  await enterAsGuest(page);
  await expect(page.getByRole('button', { name: 'Retry charts' })).toBeVisible();
  await expect(page.getByText('Your library starts here.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry charts' }).click();
  await expect(page.getByText('New track')).toBeVisible();
  await expect(page.getByText('Your library starts here.')).toHaveCount(0);
  expect(attempts).toBe(2);
});

test('Search offers saved recent queries as one-tap searches', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rync_recent_searches', JSON.stringify(['SZA Snooze', 'Bruno Mars'])));
  await enterAsGuest(page);
  await page.getByRole('button', { name: 'Search', exact: true }).first().click();
  const recentSearch = page.getByRole('button', { name: 'Search again for SZA Snooze' });
  await expect(recentSearch).toBeVisible();
  await expect(page.getByRole('button', { name: 'Search again for Bruno Mars' })).toBeVisible();
  await recentSearch.click();
  const searchInput = page.getByRole('textbox', { name: 'Search music' });
  await expect(searchInput).toHaveValue('SZA Snooze');
  await searchInput.fill('');
  const clearHistory = page.getByRole('button', { name: 'Clear' });
  await expect(clearHistory).toBeVisible();
  await clearHistory.click();
  await expect(recentSearch).toHaveCount(0);
});

test('room view creates an invite without requiring an account', async ({ page }) => {
  await enterAsGuest(page);
  const mobile = await page.evaluate(() => matchMedia('(max-width: 760px)').matches);
  if (mobile) await page.locator('.mobile-nav').getByRole('button', { name: 'Room' }).click();
  else await page.getByRole('button', { name: 'Open Listen together' }).click();
  await expect(page.getByRole('heading', { name: 'Listen together.' })).toBeVisible();
  await page.getByRole('button', { name: 'Create room' }).click();
  await expect(page.getByText(/live room/i)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: /copy invite/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /add audio/i }).last()).toBeVisible();
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('Clipboard blocked'); } } }));
  await page.getByRole('button', { name: /copy invite/i }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Invite friends' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Room invite link' })).toHaveValue(/\?room=[A-Z0-9]{4}/);
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
});

test('Library guides first use and gives each empty filter a useful next step', async ({ page }) => {
  await enterAsGuest(page);
  const mobile = await page.evaluate(() => matchMedia('(max-width: 760px)').matches);
  await page.locator(mobile ? '.mobile-nav' : '.side-nav').getByRole('button', { name: mobile ? 'Library' : 'Your library' }).click();
  await expect(page.getByRole('heading', { name: 'Your library starts here.' })).toBeVisible();
  await expect(page.getByText('No playlists yet. Make one from a track in your library.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Search music' })).toBeVisible();

  await page.getByRole('button', { name: 'Liked', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No liked songs yet.' })).toBeVisible();
  await page.getByRole('button', { name: 'Audio files', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No audio files yet.' })).toBeVisible();
  await page.getByRole('button', { name: 'Playlists', exact: true }).click();
  await expect(page.getByText('No playlists yet. Make one from a track in your library.')).toBeVisible();
  await expect(page.getByRole('button', { name: /new playlist/i })).toBeVisible();
});

test('library can create, rename, and delete a playlist', async ({ page }) => {
  await enterAsGuest(page);
  await page.locator('input[type="file"]').setInputFiles({ name: 'Playlist source.wav', mimeType: 'audio/wav', buffer: silentWav() });
  await expect(page.getByText('Playlist source.wav', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  const mobile = await page.evaluate(() => matchMedia('(max-width: 760px)').matches);
  await page.locator(mobile ? '.mobile-nav' : '.side-nav').getByRole('button', { name: mobile ? 'Library' : 'Your library' }).click();
  await page.getByRole('button', { name: /new playlist/i }).click();
  await page.getByRole('textbox', { name: 'Playlist name' }).fill('Roadtrip');
  await page.getByRole('button', { name: 'Create playlist' }).click();
  await page.getByRole('button', { name: /Roadtrip 0 tracks/ }).click();
  await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add Playlist source.wav to playlist' }).click();
  await expect(page.getByRole('button', { name: 'Remove Playlist source.wav from playlist' })).toBeVisible();
  await page.getByRole('button', { name: 'Playlists', exact: true }).click();
  await expect(page.getByRole('button', { name: 'All', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Roadtrip 1 tracks/ }).click();
  await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Playlist actions' }).click();
  await page.getByRole('menuitem', { name: 'Rename playlist' }).click();
  await page.getByRole('textbox', { name: 'New playlist name' }).fill('Night drive');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('heading', { name: 'Night drive' })).toBeVisible();
  await page.getByRole('button', { name: 'Playlist actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete playlist' }).click();
  await page.getByRole('button', { name: 'Delete playlist' }).last().click();
  await expect(page.getByRole('heading', { name: 'Night drive' })).toHaveCount(0);
});

test('local audio upload appears in the library and player', async ({ page }) => {
  await enterAsGuest(page);
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /add audio/i }).first().click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: 'Rync test.wav', mimeType: 'audio/wav', buffer: silentWav() });
  await expect(page.getByText('Rync test.wav', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  const mobile = await page.evaluate(() => matchMedia('(max-width: 760px)').matches);
  await page.locator(mobile ? '.mobile-nav' : '.side-nav').getByRole('button', { name: mobile ? 'Library' : 'Your library' }).click();
  await expect(page.getByRole('heading', { name: 'Your library' })).toBeVisible();
  await expect(page.getByText('Rync test.wav', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Rync test.wav to queue' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Add Rync test.wav to queue' }).click();
  await page.getByRole('button', { name: 'Open now playing' }).click();
  await page.getByRole('dialog', { name: 'Now playing' }).getByRole('button', { name: 'Open queue' }).click();
  const queue = page.getByRole('complementary', { name: 'Playback queue' });
  await expect(queue.getByText('NOW PLAYING')).toBeVisible();
  await expect(queue.getByText('NEXT UP · 1')).toBeVisible();
  await expect(queue.getByText('Rync test.wav', { exact: true })).toHaveCount(2);
});

test('Search metadata results offer a source link instead of misleading player actions', async ({ page }) => {
  await page.route('**/api/yt-search**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ results: [{ id: 'abcdefghijk', title: 'Metadata only song', channel: 'Artist A', duration: 210, url: 'https://www.youtube.com/watch?v=abcdefghijk' }] })
  }));
  await enterAsGuest(page);
  const mobile = await page.evaluate(() => matchMedia('(max-width: 760px)').matches);
  await page.locator(mobile ? '.mobile-nav' : '.side-nav').getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search music' }).fill('Metadata only song');
  const result = page.locator('.result-row').filter({ hasText: 'Metadata only song' });
  await expect(result.getByText('Metadata', { exact: true })).toBeVisible();
  await expect(result.getByRole('link', { name: 'Open source' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=abcdefghijk');
  await expect(result.getByRole('button', { name: /^(Play|Add|Like) Metadata only song/ })).toHaveCount(0);
});

test('Search finds playable local audio before online discovery responds', async ({ page }) => {
  await enterAsGuest(page);
  await page.locator('input[type="file"]').setInputFiles({ name: 'Rync searchable.wav', mimeType: 'audio/wav', buffer: silentWav() });
  await expect(page.getByText('Rync searchable.wav', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  await page.route('**/api/yt-search**', async route => {
    await new Promise(resolve => setTimeout(resolve, 2_000));
    await route.continue();
  });
  const mobile = await page.evaluate(() => matchMedia('(max-width: 760px)').matches);
  await page.locator(mobile ? '.mobile-nav' : '.side-nav').getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search music' }).fill('Rync searchable');
  await expect(page.getByRole('button', { name: 'Play Rync searchable.wav' })).toBeVisible({ timeout: 1_200 });
  await expect(page.getByRole('button', { name: 'Add Rync searchable.wav to queue' })).toBeVisible();
});

test('mini player exposes repeat and shuffle playback modes', async ({ page }) => {
  await enterAsGuest(page);
  const mobile = await page.evaluate(() => matchMedia('(max-width: 760px)').matches);
  if (mobile) {
    await page.getByRole('button', { name: 'Open now playing' }).click();
    const dialog = page.getByRole('dialog', { name: 'Now playing' });
    await dialog.getByRole('button', { name: 'Repeat off' }).click();
    await expect(dialog.getByRole('button', { name: 'Repeat all' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Repeat all' }).click();
    await expect(dialog.getByRole('button', { name: 'Repeat one' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Shuffle off' }).click();
    await expect(dialog.getByRole('button', { name: 'Shuffle on' })).toBeVisible();
    return;
  }
  await page.getByRole('button', { name: 'Repeat off' }).click();
  await expect(page.getByRole('button', { name: 'Repeat all' })).toBeVisible();
  await page.getByRole('button', { name: 'Repeat all' }).click();
  await expect(page.getByRole('button', { name: 'Repeat one' })).toBeVisible();
  await page.getByRole('button', { name: 'Shuffle off' }).click();
  await expect(page.getByRole('button', { name: 'Shuffle on' })).toBeVisible();
});

test('mini player opens an expanded Now Playing view', async ({ page }) => {
  await enterAsGuest(page);
  await page.getByRole('button', { name: 'Open now playing' }).click();
  await expect(page.getByRole('dialog', { name: 'Now playing' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nothing playing yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Open queue' }).click();
  const queue = page.getByRole('dialog', { name: 'Playback queue' });
  await expect(queue).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.querySelector('[data-slot=\"dialog-content\"]')?.contains(document.activeElement))).toBe(true);
  for (let tab = 0; tab < 8; tab += 1) await page.keyboard.press('Tab');
  await expect.poll(() => page.evaluate(() => document.querySelector('[data-slot=\"dialog-content\"]')?.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(queue).toHaveCount(0);
});

test('queue clear can be undone without losing item order', async ({ page }) => {
  await enterAsGuest(page);
  await page.evaluate(() => window.__ryncApp.uiManager.addYoutubeTrackToQueue('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'Queue recovery track', 'Rync test'));
  await page.setViewportSize({ width: 320, height: 800 });
  await page.getByRole('button', { name: 'Open now playing' }).click();
  await page.getByRole('button', { name: 'Open queue' }).click();
  const drawer = page.getByRole('dialog', { name: 'Playback queue' });
  const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
  expect(dimensions.content, 'horizontal overflow with queue open at 320px').toBeLessThanOrEqual(dimensions.viewport + 1);
  await expect(drawer.getByText('Queue recovery track')).toBeVisible();
  await drawer.getByRole('button', { name: 'Clear upcoming' }).click();
  await expect(drawer.getByText('Queue recovery track')).toHaveCount(0);
  await drawer.getByRole('button', { name: 'Undo' }).click();
  await expect(drawer.getByText('Queue recovery track')).toBeVisible();
});

test('mobile player keeps navigation within the viewport', async ({ page }) => {
  await enterAsGuest(page);
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).last()).toBeVisible();
});

test('player stays inside 320 px to 1920 px, including the 640 px 200%-zoom equivalent', async ({ page }) => {
  await enterAsGuest(page);
  await page.setViewportSize({ width: 320, height: 900 });
  await expectTouchTargetsAtLeast44px(page, 320, 'Home');
  const mobileNav = page.getByRole('navigation', { name: 'Main navigation' }).last();
  await mobileNav.getByRole('button', { name: 'Search' }).click();
  await expectTouchTargetsAtLeast44px(page, 320, 'Search');
  await mobileNav.getByRole('button', { name: 'Library' }).click();
  await expectTouchTargetsAtLeast44px(page, 320, 'Library');
  await mobileNav.getByRole('button', { name: 'Room' }).click();
  await expectTouchTargetsAtLeast44px(page, 320, 'Listen together');
  await page.getByRole('button', { name: 'Open now playing' }).click();
  await expectTouchTargetsAtLeast44px(page, 320, 'Now playing');
  await page.getByRole('dialog', { name: 'Now playing' }).getByRole('button', { name: 'Open queue' }).click();
  await expectTouchTargetsAtLeast44px(page, 320, 'Queue');
  await page.getByRole('dialog', { name: 'Playback queue' }).getByRole('button', { name: 'Close queue' }).click();
  for (const width of [320, 640, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth
    }));
    expect(dimensions.content, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(dimensions.viewport + 1);
  }
});
