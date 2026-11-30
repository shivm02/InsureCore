import { env } from '../config/env';
import { AppError } from '../lib/errors';

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  retries = 2,
  timeoutMs = 5000
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status >= 500 && attempt < retries) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
      }
    }
  }
  throw new AppError(
    503,
    'RATING_ENGINE_UNAVAILABLE',
    'Python rating and eligibility engine is currently unavailable',
    { cause: lastErr instanceof Error ? lastErr.message : 'timeout' }
  );
}

export async function callRatingEngine<T>(
  path: string,
  payload: unknown,
  requestId: string
): Promise<T> {
  const res = await fetchWithRetry(`${env.analyticsServiceUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Internal-Token': env.internalServiceToken,
      'X-Request-Id': requestId,
    },
    body: JSON.stringify(payload),
  });

  const body = (await res.json()) as { data?: T; detail?: string };
  if (!res.ok) {
    throw new AppError(
      res.status === 422 ? 422 : 502,
      'RATING_ENGINE_ERROR',
      body.detail ?? 'Rating engine rejected calculation parameters'
    );
  }
  return body.data as T;
}

export async function fetchAnalyticsSummary(requestId: string): Promise<unknown> {
  const res = await fetchWithRetry(
    `${env.analyticsServiceUrl}/api/v1/analytics/live-summary`,
    {
      method: 'GET',
      headers: {
        'X-Internal-Token': env.internalServiceToken,
        'X-Request-Id': requestId,
      },
    }
  );
  const body = (await res.json()) as { data?: unknown; detail?: string };
  if (!res.ok) {
    throw new AppError(502, 'ANALYTICS_ERROR', body.detail ?? 'Analytics service error');
  }
  return body.data;
}
