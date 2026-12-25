/**
 * TavernHelper (JS-Slash-Runner) isomorphic CORS bridge.
 * Follows StageDog/tavern_helper_template conventions (jsDelivr one-line import + hot reload).
 * Transport priority chain: Thin Shell Native Bridge -> Tampermonkey Bridge -> Stateless Proxy -> Direct Fetch.
 */
import {
  arrayBufferToBase64,
  attachBridgeToWindow,
  BRIDGE_VERSION,
  getWindowTargets,
  readConfiguredProxyUrl,
  saveConfiguredProxyUrl,
  type BridgeRequestInit,
  type BridgeResponse,
  type TavernCorsBridgeApi,
} from './core.js';

export type TransportKind = 'thin-shell-native' | 'gm-xmlhttprequest' | 'stateless-proxy' | 'direct-fetch';

function findNativeSmartFetch(): ((url: string, init?: BridgeRequestInit) => Promise<any>) | null {
  for (const t of getWindowTargets()) {
    if (typeof t?.__PURELUKER_SMART_FETCH__ === 'function') {
      return t.__PURELUKER_SMART_FETCH__;
    }
    if (typeof t?.__TAURI__?.core?.invoke === 'function') {
      return async (url: string, init: BridgeRequestInit = {}) => {
        const resp = await t.__TAURI__.core.invoke('proxy_http', {
          req: {
            url,
            method: (init.method || 'GET').toUpperCase(),
            headers: init.headers || {},
            body: init.body ?? null,
          },
        });
        return {
          status: resp.status,
          headers: resp.headers || {},
          bodyBase64: resp.body_base64 || resp.bodyBase64,
        };
      };
    }
  }
  return null;
}

function findUserscriptBridge(): TavernCorsBridgeApi | null {
  for (const t of getWindowTargets()) {
    const b = t?.__TAVERN_CORS_BRIDGE__ || t?.__PURELUKER_CORS_BRIDGE__;
    if (b && typeof b.fetch === 'function' && b.transport === 'gm-xmlhttprequest') {
      return b as TavernCorsBridgeApi;
    }
  }
  return null;
}

export function detectTransportChain(explicitProxyUrl?: string): TransportKind[] {
  const chain: TransportKind[] = [];
  if (findNativeSmartFetch()) chain.push('thin-shell-native');
  if (findUserscriptBridge()) chain.push('gm-xmlhttprequest');
  if (readConfiguredProxyUrl(explicitProxyUrl)) chain.push('stateless-proxy');
  chain.push('direct-fetch');
  return chain;
}

export async function relayFetch(url: string, init: BridgeRequestInit = {}): Promise<BridgeResponse> {
  // 1. Thin Shell Native Bridge (PureLuker Tauri / Capacitor / Harmony / Smart Fetch)
  const nativeFetch = findNativeSmartFetch();
  if (nativeFetch) {
    const res = await nativeFetch(url, init);
    const bodyBase64 = res.bodyBase64
      ? res.bodyBase64
      : res.bodyBytes
        ? arrayBufferToBase64(res.bodyBytes)
        : undefined;
    return {
      status: res.status ?? 200,
      headers: res.headers || {},
      bodyBase64,
      bodyText: res.bodyText,
      transport: 'thin-shell-native',
    };
  }

  // 2. Tampermonkey GM_xmlhttpRequest Bridge
  const gmBridge = findUserscriptBridge();
  if (gmBridge) {
    const res = await gmBridge.fetch(url, init);
    return { ...res, transport: res.transport || 'gm-xmlhttprequest' };
  }

  // 3. Stateless Proxy (Cloudflare Worker / Deno / Vercel / Netlify / custom)
  const proxyUrl = readConfiguredProxyUrl(init.proxyUrl);
  if (proxyUrl) {
    const targetUrl = proxyUrl.includes('{url}')
      ? proxyUrl.replace('{url}', encodeURIComponent(url))
      : `${proxyUrl.replace(/\/+$/, '')}/?url=${encodeURIComponent(url)}`;
    const res = await fetch(targetUrl, {
      method: (init.method || 'GET').toUpperCase(),
      headers: init.headers,
      body: init.body,
    });
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });
    return {
      status: res.status,
      headers,
      bodyBase64: arrayBufferToBase64(await res.arrayBuffer()),
      transport: 'stateless-proxy',
    };
  }

  // 4. Direct browser fetch fallback
  const res = await fetch(url, {
    method: (init.method || 'GET').toUpperCase(),
    headers: init.headers,
    body: init.body,
  });
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => {
    headers[k.toLowerCase()] = v;
  });
  return {
    status: res.status,
    headers,
    bodyBase64: arrayBufferToBase64(await res.arrayBuffer()),
    transport: 'direct-fetch',
  };
}

let activeRelayApi: TavernCorsBridgeApi | null = null;

export function initTavernCorsBridge(): TavernCorsBridgeApi {
  const gmBridge = findUserscriptBridge();
  const api: TavernCorsBridgeApi = {
    version: BRIDGE_VERSION,
    transport: gmBridge ? 'gm-xmlhttprequest' : detectTransportChain()[0],
    fetch: relayFetch,
    probe: () => {
      const chain = detectTransportChain();
      return {
        ok: true,
        transport: chain[0],
        version: BRIDGE_VERSION,
        chain,
      };
    },
    configure: (opts) => {
      if (typeof opts?.proxyUrl === 'string') {
        saveConfiguredProxyUrl(opts.proxyUrl);
      }
    },
    destroy: () => {
      activeRelayApi = null;
    },
  };

  activeRelayApi = api;
  if (!gmBridge) {
    attachBridgeToWindow(api);
  }
  for (const t of getWindowTargets()) {
    try {
      t.__TAVERN_CORS_BRIDGE_RELAY__ = api;
    } catch {}
  }
  return api;
}

const instance = initTavernCorsBridge();
export default instance;
