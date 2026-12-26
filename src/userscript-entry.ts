import gmFetch from '@sec-ant/gm-fetch';
import {
  discoverExistingWebView,
  mountBridgeGlobal,
  type HostBridgeApi,
} from './core.js';

declare const GM_xmlhttpRequest: unknown;
declare const GM: { xmlHttpRequest?: unknown } | undefined;

export function installUserscriptBridge(): HostBridgeApi {
  const existingWv = discoverExistingWebView(
    (globalThis as any).unsafeWindow || globalThis,
  );
  const api: HostBridgeApi = {
    version: 1,
    transport: 'gm-xmlhttprequest',
    fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      return gmFetch(input, init);
    },
    webview: existingWv,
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
  mountBridgeGlobal(api);
  return api;
}

if (typeof GM_xmlhttpRequest === 'function' || typeof GM?.xmlHttpRequest === 'function') {
  installUserscriptBridge();
}
