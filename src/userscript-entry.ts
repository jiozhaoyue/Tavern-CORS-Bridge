import {
  base64ToBytes,
  bridgeResponseToFetchResponse,
  bytesToBase64,
  discoverExistingWebView,
  fetchArgsToBridgeRequest,
  mountBridgeGlobal,
  normalizeHeaders,
  parseRawHeaders,
  type BridgeRequest,
  type BridgeResponse,
  type HostBridgeApi,
} from './core.js';

declare function GM_xmlhttpRequest(details: Record<string, any>): { abort?: () => void } | void;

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

function gmStreamFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return new Promise(async (resolve, reject) => {
    if (typeof GM_xmlhttpRequest !== 'function') {
      reject(new Error('GM_xmlhttpRequest is not available'));
      return;
    }
    const req = await fetchArgsToBridgeRequest(input, init);
    const data = req.bodyBase64 ? base64ToBytes(req.bodyBase64).buffer : undefined;
    const encoder = new TextEncoder();
    let lastLength = 0;
    let resolved = false;
    let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
      cancel() {
        try { handle?.abort?.(); } catch { /* ignore */ }
      },
    });

    const flush = (text: string) => {
      if (!controller || !text) return;
      if (text.length > lastLength) {
        const delta = text.slice(lastLength);
        lastLength = text.length;
        try { controller.enqueue(encoder.encode(delta)); } catch { /* closed */ }
      }
    };

    const ensureResolved = (resp: any) => {
      if (resolved) return;
      resolved = true;
      resolve(new Response(stream, {
        status: Number(resp?.status) || 200,
        statusText: String(resp?.statusText || ''),
        headers: parseRawHeaders(String(resp?.responseHeaders || '')),
      }));
    };

    const handle = GM_xmlhttpRequest({
      method: req.method || 'GET',
      url: req.url,
      headers: req.headers || {},
      data,
      binary: Boolean(data),
      responseType: 'text',
      timeout: req.timeoutMs || 120000,
      onprogress(resp: any) {
        ensureResolved(resp);
        if (typeof resp?.responseText === 'string') flush(resp.responseText);
      },
      onload(resp: any) {
        ensureResolved(resp);
        if (typeof resp?.responseText === 'string') flush(resp.responseText);
        try { controller?.close(); } catch { /* already closed */ }
      },
      onerror(err: any) {
        const e = new Error(err?.error || err?.statusText || 'GM_xmlhttpRequest failed');
        if (!resolved) {
          resolved = true;
          reject(e);
        } else {
          try { controller?.error(e); } catch { /* closed */ }
        }
      },
      ontimeout() {
        const e = new Error('GM_xmlhttpRequest timed out');
        if (!resolved) {
          resolved = true;
          reject(e);
        } else {
          try { controller?.error(e); } catch { /* closed */ }
        }
      },
    });

    if (init?.signal) {
      init.signal.addEventListener('abort', () => {
        try { handle?.abort?.(); } catch { /* ignore */ }
        const e = new DOMException('Aborted', 'AbortError');
        if (!resolved) {
          resolved = true;
          reject(e);
        } else {
          try { controller?.error(e); } catch { /* closed */ }
        }
      }, { once: true });
    }
  });
}

function wantsEventStream(init?: RequestInit): boolean {
  const headers = normalizeHeaders(init?.headers);
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === 'accept' && v.toLowerCase().includes('text/event-stream')) {
      return true;
    }
  }
  return false;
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
      if (wantsEventStream(init)) {
        return gmStreamFetch(input, init);
      }
      const req = await fetchArgsToBridgeRequest(input, init);
      const res = await gmRequest(req);
      return bridgeResponseToFetchResponse(res);
    },
    webview: existingWv,
    capabilities() {
      const wvSupported = api.webview.isSupported();
      return {
        cors: true,
        crossOriginHttp: true,
        customHeaders: true,
        streaming: true,
        webview: wvSupported,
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
