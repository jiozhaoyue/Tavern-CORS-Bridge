import { installLlmRouteOffload } from './llm-route-offload.js';
export interface BridgeRequest {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  bodyBase64?: string;
  timeoutMs?: number;
}

export interface BridgeResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  bodyBase64: string;
}

export interface WebViewOpenOptions {
  visible?: boolean;
  userAgentMode?: 'default' | 'desktop' | 'chrome';
  idleTimeoutMs?: number;
}

export interface HostWebViewCapability {
  isSupported(): boolean;
  isEnabled(): boolean;
  setEnabled?(enabled: boolean): void;
  open(id: string, url: string, options?: WebViewOpenOptions): Promise<void>;
  show(id: string): Promise<void>;
  hide(id: string): Promise<void>;
  close(id: string): Promise<void>;
  injectScript(id: string, code: string): Promise<void>;
  postMessage(id: string, payload: unknown): Promise<void>;
  onMessage(id: string, handler: (payload: unknown) => void): () => void;
  list(): string[];
}

export interface HostBridgeCapabilities {
  crossOriginHttp: boolean;
  customHeaders: boolean;
  streaming: boolean;
  webview: boolean;
  transport: string;
}

export interface HostBridgeApi {
  version: number;
  transport: string;
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
  webview: HostWebViewCapability;
  capabilities(): HostBridgeCapabilities;
}

export function createNoopWebViewCapability(): HostWebViewCapability {
  const unsupported = async (): Promise<void> => {
    throw new Error('Host WebView capability is not available in this runtime.');
  };
  return {
    isSupported: () => false,
    isEnabled: () => false,
    setEnabled: () => {},
    open: unsupported,
    show: unsupported,
    hide: unsupported,
    close: unsupported,
    injectScript: unsupported,
    postMessage: unsupported,
    onMessage: () => () => {},
    list: () => [],
  };
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  if (!b64) return new Uint8Array(0);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function normalizeHeaders(headers?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (headers instanceof Headers) {
    headers.forEach((v, k) => { out[k] = v; });
  } else if (Array.isArray(headers)) {
    for (const [k, v] of headers) out[k] = v;
  } else {
    for (const [k, v] of Object.entries(headers)) {
      if (v !== undefined) out[k] = String(v);
    }
  }
  return out;
}

export function parseRawHeaders(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of (raw || '').split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      out[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
    }
  }
  return out;
}

export function bridgeResponseToFetchResponse(res: BridgeResponse): Response {
  const bodyBytes = base64ToBytes(res.bodyBase64);
  const noBodyStatus = res.status === 204 || res.status === 205 || res.status === 304;
  return new Response(noBodyStatus ? null : (bodyBytes.buffer as ArrayBuffer), {
    status: res.status || 200,
    statusText: res.statusText || '',
    headers: res.headers || {},
  });
}

export async function fetchArgsToBridgeRequest(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<BridgeRequest> {
  const url = typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.toString()
      : input.url;
  const method = (init?.method || (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET') || 'GET').toUpperCase();
  const headers = normalizeHeaders(init?.headers || (typeof input !== 'string' && !(input instanceof URL) ? input.headers : undefined));
  let bodyBase64: string | undefined;
  const body = init?.body;
  if (body !== undefined && body !== null) {
    if (typeof body === 'string') {
      bodyBase64 = bytesToBase64(new TextEncoder().encode(body));
    } else if (body instanceof Uint8Array) {
      bodyBase64 = bytesToBase64(body);
    } else if (body instanceof ArrayBuffer) {
      bodyBase64 = bytesToBase64(new Uint8Array(body));
    } else if (typeof Blob !== 'undefined' && body instanceof Blob) {
      bodyBase64 = bytesToBase64(new Uint8Array(await body.arrayBuffer()));
    } else if (body instanceof URLSearchParams) {
      bodyBase64 = bytesToBase64(new TextEncoder().encode(body.toString()));
    } else {
      bodyBase64 = bytesToBase64(new TextEncoder().encode(String(body)));
    }
  }
  return { url, method, headers, bodyBase64 };
}

export function discoverExistingWebView(target: any): HostWebViewCapability {
  const existing = target?.__HOST_BRIDGE__?.webview;
  if (existing && typeof existing.isSupported === 'function' && typeof existing.open === 'function') {
    return existing as HostWebViewCapability;
  }
  return createNoopWebViewCapability();
}

export function wantsStreamingRequest(init?: RequestInit): boolean {
  const headers = normalizeHeaders(init?.headers);
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === 'accept' && v.toLowerCase().includes('text/event-stream')) {
      return true;
    }
  }
  const body = init?.body;
  if (typeof body === 'string') {
    if (/"stream"\s*:\s*true\b/i.test(body)) return true;
  } else if (body instanceof Uint8Array || body instanceof ArrayBuffer) {
    try {
      const view = body instanceof Uint8Array ? body : new Uint8Array(body);
      if (view.byteLength <= 1024 * 1024) {
        const preview = new TextDecoder().decode(view);
        if (/"stream"\s*:\s*true\b/i.test(preview)) return true;
      }
    } catch { /* ignore */ }
  }
  return false;
}

export function mountBridgeGlobal(api: HostBridgeApi): void {
  const targets: any[] = [globalThis];
  try {
    const uw = (globalThis as any).unsafeWindow;
    if (uw && uw !== globalThis) targets.push(uw);
  } catch { /* ignore */ }
  for (const t of targets) {
    try {
      const prevWv = discoverExistingWebView(t);
      if (!api.webview.isSupported() && prevWv.isSupported()) {
        api.webview = prevWv;
      }
      t.__HOST_BRIDGE__ = api;
      installLlmRouteOffload(() => t.__HOST_BRIDGE__, t);
    } catch { /* ignore */ }
  }
}
