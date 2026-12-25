import {
  bytesToBase64,
  discoverExistingWebView,
  mountBridgeGlobal,
  normalizeHeaders,
  type HostBridgeApi,
  type HostWebViewCapability,
} from './core.js';

export interface HelperBridgeOptions {
  proxyUrl?: string;
}

const PROXY_STORAGE_KEY = 'host_bridge_proxy_url_v1';

function getSavedProxyUrl(): string {
  try {
    return globalThis.localStorage?.getItem(PROXY_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function getTargets(): any[] {
  const list: any[] = [globalThis];
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
      list.push(window.parent);
    }
  } catch { /* cross-origin parent */ }
  try {
    if (typeof window !== 'undefined' && window.top && window.top !== window) {
      list.push(window.top);
    }
  } catch { /* cross-origin top */ }
  return list;
}

function findExistingBridge(): HostBridgeApi | null {
  for (const t of getTargets()) {
    const b = t?.__HOST_BRIDGE__ as HostBridgeApi | undefined;
    if (b && typeof b.fetch === 'function') {
      return b;
    }
  }
  return null;
}

function findExistingWebView(): HostWebViewCapability {
  for (const t of getTargets()) {
    const wv = discoverExistingWebView(t);
    if (wv.isSupported()) return wv;
  }
  return discoverExistingWebView(globalThis);
}

async function bodyInitToEnvelope(body?: BodyInit | null): Promise<{ body?: string; bodyBase64?: string }> {
  if (body === undefined || body === null) return {};
  if (typeof body === 'string') return { body };
  if (body instanceof URLSearchParams) return { body: body.toString() };
  if (body instanceof Uint8Array) return { bodyBase64: bytesToBase64(body) };
  if (body instanceof ArrayBuffer) return { bodyBase64: bytesToBase64(new Uint8Array(body)) };
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    return { bodyBase64: bytesToBase64(new Uint8Array(await body.arrayBuffer())) };
  }
  return { body: String(body) };
}

export function createIsomorphicBridge(opts: HelperBridgeOptions = {}): HostBridgeApi {
  const existing = findExistingBridge();
  const webview = findExistingWebView();
  const proxyUrl = opts.proxyUrl ?? getSavedProxyUrl();

  // 1. Existing Host Native, MV3 Extension or Userscript Bridge (preserve & compose)
  if (
    existing &&
    (existing.transport === 'host-native' ||
      existing.transport === 'mv3-extension' ||
      existing.transport === 'gm-xmlhttprequest')
  ) {
    const existingCaps = typeof existing.capabilities === 'function' ? existing.capabilities() : null;
    const crossOriginHttp = existingCaps ? Boolean(existingCaps.crossOriginHttp) : true;
    const customHeaders = existingCaps ? Boolean(existingCaps.customHeaders) : crossOriginHttp;
    const streaming = existingCaps ? Boolean(existingCaps.streaming) : true;
    const wrapped: HostBridgeApi = {
      version: 1,
      transport: existing.transport,
      fetch: (input, init) => existing.fetch(input, init),
      webview: existing.webview?.isSupported?.() ? existing.webview : webview,
      capabilities() {
        return {
          crossOriginHttp,
          customHeaders,
          streaming,
          webview: wrapped.webview.isSupported(),
          transport: wrapped.transport,
        };
      },
    };
    return wrapped;
  }

  // 2. Stateless CORS Proxy (standard POST /v1/proxy JSON envelope)
  if (proxyUrl) {
    const cleanProxy = proxyUrl.replace(/\/+$/, '');
    const endpoint = cleanProxy.endsWith('/v1/proxy') ? cleanProxy : `${cleanProxy}/v1/proxy`;
    const api: HostBridgeApi = {
      version: 1,
      transport: 'stateless-proxy',
      async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const method = (init?.method || (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET') || 'GET').toUpperCase();
        const headers = normalizeHeaders(init?.headers || (typeof input !== 'string' && !(input instanceof URL) ? input.headers : undefined));
        const bodyEnv = await bodyInitToEnvelope(init?.body);
        return globalThis.fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, method, headers, ...bodyEnv }),
          signal: init?.signal,
        });
      },
      webview,
      capabilities() {
        return {
          crossOriginHttp: true,
          customHeaders: true,
          streaming: true,
          webview: api.webview.isSupported(),
          transport: api.transport,
        };
      },
    };
    return api;
  }

  // 3. Direct Fetch Fallback
  const directApi: HostBridgeApi = {
    version: 1,
    transport: 'direct-fetch',
    fetch: (input, init) => globalThis.fetch(input, init),
    webview,
    capabilities() {
      return {
        crossOriginHttp: false,
        customHeaders: false,
        streaming: true,
        webview: directApi.webview.isSupported(),
        transport: directApi.transport,
      };
    },
  };
  return directApi;
}

export function installHelperBridge(opts: HelperBridgeOptions = {}): HostBridgeApi {
  const api = createIsomorphicBridge(opts);
  mountBridgeGlobal(api);
  return api;
}

if (typeof window !== 'undefined' && typeof process === 'undefined') {
  installHelperBridge();
}
