import {
  arrayBufferToBase64,
  attachBridgeToWindow,
  BRIDGE_VERSION,
  parseRawHeaders,
  type BridgeRequestInit,
  type BridgeResponse,
  type TavernCorsBridgeApi,
} from './core.js';

declare function GM_xmlhttpRequest(details: Record<string, unknown>): void;

export function gmFetch(url: string, init: BridgeRequestInit = {}): Promise<BridgeResponse> {
  return new Promise((resolve, reject) => {
    if (typeof GM_xmlhttpRequest !== 'function') {
      reject(new Error('GM_xmlhttpRequest is unavailable in this environment'));
      return;
    }
    GM_xmlhttpRequest({
      method: (init.method || 'GET').toUpperCase(),
      url,
      headers: init.headers || {},
      data: init.body,
      timeout: init.timeoutMs || 60_000,
      responseType: 'arraybuffer',
      onload: (resp: any) => {
        const headers = parseRawHeaders(resp.responseHeaders || '');
        const hasBuf = resp.response instanceof ArrayBuffer || ArrayBuffer.isView(resp.response);
        const bodyBase64 = hasBuf
          ? arrayBufferToBase64(resp.response instanceof ArrayBuffer ? resp.response : new Uint8Array(resp.response.buffer, resp.response.byteOffset, resp.response.byteLength))
          : undefined;
        resolve({
          status: resp.status || 200,
          headers,
          bodyBase64,
          bodyText: bodyBase64 ? undefined : String(resp.responseText || ''),
          transport: 'gm-xmlhttprequest',
        });
      },
      onerror: (err: any) => reject(new Error(err?.error || err?.statusText || 'GM_xmlhttpRequest failed')),
      ontimeout: () => reject(new Error('GM_xmlhttpRequest timed out')),
    });
  });
}

export function initUserscriptBridge(): TavernCorsBridgeApi {
  const api: TavernCorsBridgeApi = {
    version: BRIDGE_VERSION,
    transport: 'gm-xmlhttprequest',
    fetch: gmFetch,
    probe: () => ({
      ok: typeof GM_xmlhttpRequest === 'function',
      transport: 'gm-xmlhttprequest',
      version: BRIDGE_VERSION,
      chain: ['gm-xmlhttprequest'],
    }),
  };
  attachBridgeToWindow(api);
  return api;
}

if (typeof GM_xmlhttpRequest === 'function') {
  initUserscriptBridge();
}
