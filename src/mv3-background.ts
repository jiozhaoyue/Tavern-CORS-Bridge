import { base64ToBytes, bytesToBase64 } from './core.js';

declare const chrome: any;

interface FetchStartMessage {
  type: 'TCB_FETCH_START';
  id: string;
  url: string;
  method?: string;
  headers?: Record<string, string>;
  bodyBase64?: string;
  stream?: boolean;
}

interface FetchAbortMessage {
  type: 'TCB_FETCH_ABORT';
  id: string;
}

const activeControllers = new Map<string, AbortController>();

function headersToPlain(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

chrome.runtime.onConnect.addListener((port: any) => {
  if (port.name !== 'tcb-bridge') return;

  const portIds = new Set<string>();

  port.onDisconnect.addListener(() => {
    for (const id of portIds) {
      activeControllers.get(id)?.abort();
      activeControllers.delete(id);
    }
    portIds.clear();
  });

  port.onMessage.addListener((rawMsg: FetchStartMessage | FetchAbortMessage) => {
    if (!rawMsg || typeof rawMsg !== 'object') return;

    if (rawMsg.type === 'TCB_FETCH_ABORT') {
      activeControllers.get(rawMsg.id)?.abort();
      activeControllers.delete(rawMsg.id);
      portIds.delete(rawMsg.id);
      return;
    }

    if (rawMsg.type !== 'TCB_FETCH_START') return;
    if (!/^https?:\/\//i.test(rawMsg.url || '')) {
      port.postMessage({ type: 'TCB_FETCH_ERROR', id: rawMsg.id, error: 'Only http(s) URLs are supported' });
      return;
    }

    const ac = new AbortController();
    activeControllers.set(rawMsg.id, ac);
    portIds.add(rawMsg.id);

    void (async () => {
      try {
        const method = (rawMsg.method || 'GET').toUpperCase();
        const body =
          method === 'GET' || method === 'HEAD' || !rawMsg.bodyBase64
            ? undefined
            : (base64ToBytes(rawMsg.bodyBase64).buffer as ArrayBuffer);

        const res = await fetch(rawMsg.url, {
          method,
          headers: rawMsg.headers || {},
          body,
          signal: ac.signal,
        });

        const plainHeaders = headersToPlain(res.headers);
        const contentType = String(plainHeaders['content-type'] || '').toLowerCase();
        const shouldStream = Boolean(rawMsg.stream) || contentType.includes('text/event-stream');
        if (shouldStream && res.body) {
          port.postMessage({
            type: 'TCB_FETCH_HEADERS',
            id: rawMsg.id,
            status: res.status,
            statusText: res.statusText || '',
            headers: plainHeaders,
          });
          const reader = res.body.getReader();
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value && value.byteLength > 0) {
              port.postMessage({
                type: 'TCB_FETCH_CHUNK',
                id: rawMsg.id,
                chunkBase64: bytesToBase64(value),
              });
            }
          }
          port.postMessage({ type: 'TCB_FETCH_DONE', id: rawMsg.id });
        } else {
          const buf = new Uint8Array(await res.arrayBuffer());
          port.postMessage({
            type: 'TCB_FETCH_RESPONSE',
            id: rawMsg.id,
            status: res.status,
            statusText: res.statusText || '',
            headers: plainHeaders,
            bodyBase64: bytesToBase64(buf),
          });
        }
      } catch (err) {
        port.postMessage({
          type: 'TCB_FETCH_ERROR',
          id: rawMsg.id,
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        activeControllers.delete(rawMsg.id);
        portIds.delete(rawMsg.id);
      }
    })();
  });
});
