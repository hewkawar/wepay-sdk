import { WEPAY_DEFAULT_TIMEOUT_MS } from './constants.js';
import { WePayHttpError, WePayTimeoutError, WePayValidationError } from './errors.js';
import type { WePayFetch } from './types.js';

export interface SendHttpRequestOptions {
  url: string;
  method: 'GET' | 'POST';
  fetchImpl?: WePayFetch | undefined;
  timeoutMs?: number | undefined;
  signal?: AbortSignal | undefined;
  baseHeaders?: Record<string, string> | undefined;
  headers?: Record<string, string> | undefined;
  contentType?: string | undefined;
  body?: string | undefined;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function resolveFetch(fetchImpl?: WePayFetch): WePayFetch {
  const resolved = fetchImpl ?? globalThis.fetch;
  if (typeof resolved !== 'function') {
    throw new WePayValidationError(
      'global fetch is unavailable; use Node.js 18+ or pass options.fetch',
      'fetch',
    );
  }
  return resolved;
}

export function resolveTimeoutMs(timeoutMs?: number): number {
  const resolved = timeoutMs ?? WEPAY_DEFAULT_TIMEOUT_MS;
  if (!Number.isFinite(resolved) || resolved <= 0) {
    throw new WePayValidationError('timeoutMs must be a positive number', 'timeoutMs');
  }
  return resolved;
}

export async function sendHttpRequest(options: SendHttpRequestOptions): Promise<string> {
  const externalSignal = options.signal;
  if (externalSignal?.aborted) {
    externalSignal.throwIfAborted();
  }

  const fetchImpl = resolveFetch(options.fetchImpl);
  const timeoutMs = resolveTimeoutMs(options.timeoutMs);
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = (): void => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const headers = new Headers(options.baseHeaders);
  if (options.headers) {
    for (const [key, value] of Object.entries(options.headers)) {
      headers.set(key, value);
    }
  }
  if (options.contentType !== undefined) {
    headers.set('Content-Type', options.contentType);
  }

  const init: RequestInit = {
    method: options.method,
    headers,
    signal: controller.signal,
  };
  if (options.method !== 'GET' && options.body !== undefined) {
    init.body = options.body;
  }

  try {
    const response = await fetchImpl(options.url, init);
    const responseText = await response.text();
    if (!response.ok) {
      throw new WePayHttpError(response.status, response.statusText, responseText);
    }
    return responseText;
  } catch (error) {
    if (timedOut) {
      throw new WePayTimeoutError(timeoutMs, options.url, { cause: error });
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
