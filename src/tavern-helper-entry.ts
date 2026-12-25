import {
  bridgeResponseToFetchResponse,
  bytesToBase64,
  discoverExistingWebView,
  fetchArgsToBridgeRequest,
  mountBridgeGlobal,
  normalizeHeaders,
  type BridgeRequest,
  type BridgeResponse,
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
    if (b && (typeof b.request === 'function' || typeof b.fetch === 'function')) {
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

async function responseToBridgeResponse(res: Response): Promise<BridgeResponse> {
  const buf = new Uint8Array(await res.arrayBuffer());
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => { headers[k] = v; });
  return {
    status: res.status,
    statusText: res.statusText,
    headers,
    bodyBase64: bytesToBase64(buf),
  };
}

async function coerceToWebResponse(res: unknown): Promise<Response> {
  if (res instanceof Response) return res;
  const r = res as Record<string, any> | null | undefined;
  if (r && typeof r.arrayBuffer === 'function' && r.headers) {
    return r as unknown as Response;
  }
  const status = Number(r?.status) || 200;
  const noBody = status === 204 || status === 205 || status === 304;
  if (noBody) {
    return new Response(null, { status, statusText: String(r?.statusText || ''), headers: r?.headers || {} });
  }
  if (typeof r?.bodyBase64 === 'string') {
    return bridgeResponseToFetchResponse({
      status,
      statusText: String(r?.statusText || ''),
      headers: r?.headers || {},
      bodyBase64: r.bodyBase64,
    });
  }
  if (r?.bodyBytes instanceof Uint8Array) {
    return new Response(r.bodyBytes as BodyInit, {
      status,
      statusText: String(r?.statusText || ''),
      headers: r?.headers || {},
    });
  }
  return new Response(typeof r?.bodyText === 'string' ? r.bodyText : '', {
    status,
    statusText: String(r?.statusText || ''),
    headers: r?.headers || {},
  });
}

async function bodyInitToText(body?: BodyInit | null): Promise<string | undefined> {
  if (body === undefined || body === null) return undefined;
  if (typeof body === 'string') return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (body instanceof Uint8Array) return new TextDecoder().decode(body);
  if (body instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(body));
  if (typeof Blob !== 'undefined' && body instanceof Blob) return await body.text();
  return String(body);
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
    const isCors = existingCaps ? Boolean(existingCaps.cors ?? existingCaps.crossOriginHttp) : true;
    const isStreaming = existingCaps ? Boolean(existingCaps.streaming) : existing.transport === 'gm-xmlhttprequest';
    const isCustomHeaders = existingCaps ? Boolean(existingCaps.customHeaders ?? isCors) : isCors;
    const wrapped: HostBridgeApi = {
      version: 1,
      transport: existing.transport,
      async request(req: BridgeRequest): Promise<BridgeResponse> {
        if (typeof existing.request === 'function') {
          return existing.request(req);
        }
        const rawRes = await existing.fetch(req.url, {
          method: req.method || 'GET',
          headers: req.headers,
          body: req.bodyBase64 ? (await bridgeResponseToFetchResponse({
            status: 200, statusText: '', headers: {}, bodyBase64: req.bodyBase64,
          }).arrayBuffer()) : undefined,
        });
        const res = await coerceToWebResponse(rawRes);
        return responseToBridgeResponse(res);
      },
      async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        if (typeof existing.fetch === 'function') {
          return coerceToWebResponse(await existing.fetch(input, init));
        }
        const req = await fetchArgsToBridgeRequest(input, init);
        const res = await existing.request(req);
        return bridgeResponseToFetchResponse(res);
      },
      webview: existing.webview?.isSupported?.() ? existing.webview : webview,
      capabilities() {
        const wvSupported = wrapped.webview.isSupported();
        return {
          cors: isCors,
          crossOriginHttp: isCors,
          customHeaders: isCustomHeaders,
          streaming: isStreaming,
          webview: wvSupported,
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
      async request(req: BridgeRequest): Promise<BridgeResponse> {
        const res = await api.fetch(req.url, {
          method: req.method || 'GET',
          headers: req.headers,
          body: req.bodyBase64 ? (await bridgeResponseToFetchResponse({
            status: 200, statusText: '', headers: {}, bodyBase64: req.bodyBase64,
          }).arrayBuffer()) : undefined,
        });
        return responseToBridgeResponse(res);
      },
      async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const method = (init?.method || (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET') || 'GET').toUpperCase();
        const headers = normalizeHeaders(init?.headers || (typeof input !== 'string' && !(input instanceof URL) ? input.headers : undefined));
        const bodyText = await bodyInitToText(init?.body);
        return globalThis.fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, method, headers, body: bodyText }),
          signal: init?.signal,
        });
      },
      webview,
      capabilities() {
        return {
          cors: true,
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
    async request(req: BridgeRequest): Promise<BridgeResponse> {
      const res = await globalThis.fetch(req.url, {
        method: req.method || 'GET',
        headers: req.headers,
        body: req.bodyBase64 ? (await bridgeResponseToFetchResponse({
          status: 200, statusText: '', headers: {}, bodyBase64: req.bodyBase64,
        }).arrayBuffer()) : undefined,
      });
      return responseToBridgeResponse(res);
    },
    fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      return globalThis.fetch(input, init);
    },
    webview,
    capabilities() {
      return {
        cors: false,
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
