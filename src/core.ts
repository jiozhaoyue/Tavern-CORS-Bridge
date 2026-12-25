export interface BridgeRequestInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  proxyUrl?: string;
}

export interface BridgeResponse {
  status: number;
  headers: Record<string, string>;
  bodyBase64?: string;
  bodyText?: string;
  transport?: string;
}

export interface BridgeProbeResult {
  ok: boolean;
  transport: string;
  version: string;
  chain?: string[];
}

export interface TavernCorsBridgeApi {
  version: string;
  transport: string;
  fetch: (url: string, init?: BridgeRequestInit) => Promise<BridgeResponse>;
  probe: () => BridgeProbeResult;
  configure?: (opts: { proxyUrl?: string }) => void;
  destroy?: () => void;
}

export const BRIDGE_VERSION = '1.0.0';
export const PROXY_STORAGE_KEY = 'tavern_cors_bridge_proxy_url_v1';

export function parseRawHeaders(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of String(raw || '').split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      const k = line.slice(0, idx).trim().toLowerCase();
      const v = line.slice(idx + 1).trim();
      if (k) out[k] = out[k] ? `${out[k]}, ${v}` : v;
    }
  }
  return out;
}

export function arrayBufferToBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const chunkSize = 0x8000;
  let bin = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

export function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function getWindowTargets(): any[] {
  const seen = new Set<any>();
  const targets: any[] = [];
  const add = (t: any) => {
    if (t && !seen.has(t)) {
      seen.add(t);
      targets.push(t);
    }
  };
  add(globalThis);
  try {
    if (typeof (globalThis as any).unsafeWindow !== 'undefined') {
      add((globalThis as any).unsafeWindow);
    }
  } catch {}
  try {
    if (typeof window !== 'undefined') {
      add(window);
      if (window.parent && window.parent !== window) add(window.parent);
      if (window.top && window.top !== window) add(window.top);
    }
  } catch {}
  return targets;
}

export function attachBridgeToWindow(api: TavernCorsBridgeApi): void {
  for (const t of getWindowTargets()) {
    try {
      t.__TAVERN_CORS_BRIDGE__ = api;
      t.__PURELUKER_CORS_BRIDGE__ = api;
    } catch {}
  }
}

export function readConfiguredProxyUrl(explicit?: string): string {
  if (explicit && explicit.trim()) return explicit.trim();
  try {
    const ls = (globalThis as any).localStorage;
    const saved = ls?.getItem?.(PROXY_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {}
  return '';
}

export function saveConfiguredProxyUrl(url: string): void {
  try {
    const ls = (globalThis as any).localStorage;
    if (!url.trim()) ls?.removeItem?.(PROXY_STORAGE_KEY);
    else ls?.setItem?.(PROXY_STORAGE_KEY, url.trim());
  } catch {}
}
