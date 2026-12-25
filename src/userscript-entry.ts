import {
  base64ToBytes,
  bridgeResponseToFetchResponse,
  bytesToBase64,
  discoverExistingWebView,
  fetchArgsToBridgeRequest,
  mountBridgeGlobal,
  parseRawHeaders,
  type BridgeRequest,
  type BridgeResponse,
  type HostBridgeApi,
} from './core.js';

declare function GM_xmlhttpRequest(details: Record<string, any>): void;

function gmRequest(req: BridgeRequest): Promise<BridgeResponse> {
  return new Promise((resolve, reject) => {
    if (typeof GM_xmlhttpRequest !== 'function') {
      reject(new Error('GM_xmlhttpRequest is not available'));
      return;
    }
    const data = req.bodyBase64 ? base64ToBytes(req.bodyBase64).buffer : undefined;
    GM_xmlhttpRequest({
      method: req.method || 'GET',
      url: req.url,
      headers: req.headers || {},
      data,
      binary: Boolean(data),
      responseType: 'arraybuffer',
      timeout: req.timeoutMs || 60000,
      onload(resp: any) {
        const buf = resp.response instanceof ArrayBuffer
          ? new Uint8Array(resp.response)
          : new Uint8Array(0);
        resolve({
          status: Number(resp.status) || 200,
          statusText: String(resp.statusText || ''),
          headers: parseRawHeaders(String(resp.responseHeaders || '')),
          bodyBase64: bytesToBase64(buf),
        });
      },
      onerror(err: any) {
        reject(new Error(err?.error || err?.statusText || 'GM_xmlhttpRequest failed'));
      },
      ontimeout() {
        reject(new Error('GM_xmlhttpRequest timed out'));
      },
    });
  });
}

export function installUserscriptBridge(): HostBridgeApi {
  const existingWv = discoverExistingWebView(
    (globalThis as any).unsafeWindow || globalThis,
  );
  const api: HostBridgeApi = {
    version: 1,
    transport: 'gm-xmlhttprequest',
    request: gmRequest,
    async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const req = await fetchArgsToBridgeRequest(input, init);
      const res = await gmRequest(req);
      return bridgeResponseToFetchResponse(res);
    },
    webview: existingWv,
    capabilities() {
      return {
        cors: true,
        webview: api.webview.isSupported(),
        transport: api.transport,
      };
    },
  };
  mountBridgeGlobal(api);
  return api;
}

if (typeof GM_xmlhttpRequest === 'function') {
  installUserscriptBridge();
}
