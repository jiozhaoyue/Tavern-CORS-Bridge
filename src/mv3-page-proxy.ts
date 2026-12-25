import {
  base64ToBytes,
  bridgeResponseToFetchResponse,
  discoverExistingWebView,
  fetchArgsToBridgeRequest,
  mountBridgeGlobal,
  wantsStreamingRequest,
  type BridgeRequest,
  type BridgeResponse,
  type HostBridgeApi,
} from './core.js';

const REQ_CHANNEL = '__TCB_MV3_REQ_V1__';
const RES_CHANNEL = '__TCB_MV3_RES_V1__';

function getTargetOrigin(): string {
  const origin = window.location?.origin;
  return origin && origin !== 'null' ? origin : '*';
}

let reqCounter = 0;
const listeners = new Map<string, (msg: any) => void>();

window.addEventListener('message', (ev) => {
  if (ev.source !== window) return;
  const expected = getTargetOrigin();
  if (expected !== '*' && ev.origin && ev.origin !== expected) return;
  const data = ev.data;
  if (!data || data.channel !== RES_CHANNEL || !data.payload) return;
  const fn = listeners.get(data.payload.id);
  if (fn) fn(data.payload);
});

function nextId(): string {
  reqCounter += 1;
  return `tcb_mv3_${Date.now().toString(36)}_${reqCounter}`;
}

function mv3Request(req: BridgeRequest): Promise<BridgeResponse> {
  const id = nextId();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      listeners.delete(id);
      window.postMessage({ channel: REQ_CHANNEL, payload: { type: 'TCB_FETCH_ABORT', id } }, getTargetOrigin());
      reject(new Error('MV3 bridge request timed out'));
    }, req.timeoutMs || 60_000);

    listeners.set(id, (msg) => {
      if (msg.type === 'TCB_FETCH_RESPONSE') {
        clearTimeout(timer);
        listeners.delete(id);
        resolve({
          status: Number(msg.status) || 200,
          statusText: String(msg.statusText || ''),
          headers: msg.headers || {},
          bodyBase64: String(msg.bodyBase64 || ''),
        });
      } else if (msg.type === 'TCB_FETCH_ERROR') {
        clearTimeout(timer);
        listeners.delete(id);
        reject(new Error(String(msg.error || 'MV3 bridge error')));
      }
    });

    window.postMessage({
      channel: REQ_CHANNEL,
      payload: {
        type: 'TCB_FETCH_START',
        id,
        url: req.url,
        method: req.method || 'GET',
        headers: req.headers || {},
        bodyBase64: req.bodyBase64,
        stream: false,
      },
    }, getTargetOrigin());
  });
}

async function mv3StreamFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const req = await fetchArgsToBridgeRequest(input, init);
  const id = nextId();
  return new Promise((resolve, reject) => {
    let resolved = false;
    let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
      cancel() {
        listeners.delete(id);
        window.postMessage({ channel: REQ_CHANNEL, payload: { type: 'TCB_FETCH_ABORT', id } }, getTargetOrigin());
      },
    });

    listeners.set(id, (msg) => {
      if (msg.type === 'TCB_FETCH_HEADERS') {
        if (!resolved) {
          resolved = true;
          resolve(new Response(stream, {
            status: Number(msg.status) || 200,
            statusText: String(msg.statusText || ''),
            headers: msg.headers || {},
          }));
        }
      } else if (msg.type === 'TCB_FETCH_CHUNK') {
        if (controller && msg.chunkBase64) {
          try { controller.enqueue(base64ToBytes(msg.chunkBase64)); } catch { /* closed */ }
        }
      } else if (msg.type === 'TCB_FETCH_DONE') {
        listeners.delete(id);
        try { controller?.close(); } catch { /* closed */ }
      } else if (msg.type === 'TCB_FETCH_RESPONSE') {
        listeners.delete(id);
        if (!resolved) {
          resolved = true;
          resolve(bridgeResponseToFetchResponse({
            status: Number(msg.status) || 200,
            statusText: String(msg.statusText || ''),
            headers: msg.headers || {},
            bodyBase64: String(msg.bodyBase64 || ''),
          }));
        }
      } else if (msg.type === 'TCB_FETCH_ERROR') {
        listeners.delete(id);
        const err = new Error(String(msg.error || 'MV3 stream error'));
        if (!resolved) {
          resolved = true;
          reject(err);
        } else {
          try { controller?.error(err); } catch { /* closed */ }
        }
      }
    });

    if (init?.signal) {
      init.signal.addEventListener('abort', () => {
        listeners.delete(id);
        window.postMessage({ channel: REQ_CHANNEL, payload: { type: 'TCB_FETCH_ABORT', id } }, getTargetOrigin());
        const err = new DOMException('Aborted', 'AbortError');
        if (!resolved) {
          resolved = true;
          reject(err);
        } else {
          try { controller?.error(err); } catch { /* closed */ }
        }
      }, { once: true });
    }

    window.postMessage({
      channel: REQ_CHANNEL,
      payload: {
        type: 'TCB_FETCH_START',
        id,
        url: req.url,
        method: req.method || 'GET',
        headers: req.headers || {},
        bodyBase64: req.bodyBase64,
        stream: true,
      },
    }, getTargetOrigin());
  });
}

export function installMv3Bridge(): HostBridgeApi {
  const existingWv = discoverExistingWebView(globalThis);
  const api: HostBridgeApi = {
    version: 1,
    transport: 'mv3-extension',
    async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      if (wantsStreamingRequest(init)) {
        return mv3StreamFetch(input, init);
      }
      const req = await fetchArgsToBridgeRequest(input, init);
      const res = await mv3Request(req);
      return bridgeResponseToFetchResponse(res);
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

installMv3Bridge();
