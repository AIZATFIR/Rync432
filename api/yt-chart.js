const CHART_TTL_MS = 30 * 60 * 1000;
const CHART_CACHE_CONTROL = 'public, s-maxage=1800, stale-while-revalidate=21600';
const CHART_REQUEST_TIMEOUT_MS = 4_000;
const RESULT_LIMIT = 50;
const chartCache = new Map();
const inFlightCharts = new Map();

function durationSeconds(value = '') {
  const match = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return 0;
  return Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
}

function durationLabel(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function response(statusCode, body) {
  return { statusCode, body };
}

async function fetchChart(region, key) {
  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.search = new URLSearchParams({
    key,
    part: 'snippet,contentDetails',
    chart: 'mostPopular',
    regionCode: region,
    videoCategoryId: '10',
    maxResults: String(RESULT_LIMIT)
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CHART_REQUEST_TIMEOUT_MS);
  try {
    const apiResponse = await fetch(url, { signal: controller.signal });
    const data = await apiResponse.json().catch(() => ({}));
    if (!apiResponse.ok) {
      const reason = data?.error?.errors?.[0]?.reason;
      if (apiResponse.status === 403 && ['quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded'].includes(reason)) {
        return response(429, { error: 'RATE_LIMITED', retryable: true });
      }
      if ([400, 403].includes(apiResponse.status)) return response(503, { error: 'PROVIDER_CONFIGURATION_ERROR', retryable: false });
      return response(502, { error: 'PROVIDER_UNAVAILABLE', retryable: true });
    }

    const apiDataFetchedAt = Date.now();
    const results = (Array.isArray(data.items) ? data.items : [])
      .filter(item => /^[A-Za-z0-9_-]{11}$/.test(item?.id || ''))
      .map(item => {
        const duration = durationSeconds(item.contentDetails?.duration || '');
        const thumbnails = item.snippet?.thumbnails || {};
        return {
          id: item.id,
          title: item.snippet?.title || 'YouTube video',
          channel: item.snippet?.channelTitle || 'YouTube channel',
          duration,
          durationText: duration ? durationLabel(duration) : '',
          thumbnail: thumbnails.maxres?.url || thumbnails.high?.url || thumbnails.medium?.url || thumbnails.default?.url || '',
          url: `https://www.youtube.com/watch?v=${item.id}`,
          apiDataFetchedAt
        };
      });
    return response(200, { results, source: 'youtube_chart', fetchedAt: apiDataFetchedAt });
  } catch (error) {
    return response(error.name === 'AbortError' ? 504 : 502, {
      error: error.name === 'AbortError' ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNAVAILABLE',
      retryable: true
    });
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  const region = (typeof req.query?.region === 'string' ? req.query.region : 'ID').toUpperCase();
  if (!/^[A-Z]{2}$/.test(region)) return res.status(400).json({ error: 'INVALID_REGION' });
  const key = process.env.YOUTUBE_DATA_API_KEY;
  if (!key) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'PROVIDER_NOT_CONFIGURED', retryable: false });
  }

  res.setHeader('Cache-Control', CHART_CACHE_CONTROL);
  const cached = chartCache.get(region);
  if (cached && Date.now() - cached.storedAt < CHART_TTL_MS) {
    return res.status(200).json({ ...cached.body, cached: true });
  }

  let chart = inFlightCharts.get(region);
  if (!chart) {
    chart = fetchChart(region, key);
    inFlightCharts.set(region, chart);
  }
  try {
    const result = await chart;
    if (result.statusCode === 200) chartCache.set(region, { body: result.body, storedAt: Date.now() });
    if (result.statusCode !== 200 && cached) {
      return res.status(200).json({ ...cached.body, cached: true, stale: true });
    }
    return res.status(result.statusCode).json(result.body);
  } finally {
    if (inFlightCharts.get(region) === chart) inFlightCharts.delete(region);
  }
}
