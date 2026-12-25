declare const chrome: any;

const REQ_CHANNEL = '__TCB_MV3_REQ_V1__';
const RES_CHANNEL = '__TCB_MV3_RES_V1__';

let port: any = null;
const pending = new Set<string>();

function ensurePort(): any {
  if (port) return port;
  const connected = chrome.runtime.connect({ name: 'tcb-bridge' });
  connected.onMessage.addListener((msg: any) => {
    if (!msg || typeof msg.id !== 'string') return;
    if (msg.type === 'TCB_FETCH_RESPONSE' || msg.type === 'TCB_FETCH_DONE' || msg.type === 'TCB_FETCH_ERROR') {
      pending.delete(msg.id);
    }
    window.postMessage({ channel: RES_CHANNEL, payload: msg }, '*');
  });
  connected.onDisconnect.addListener(() => {
    port = null;
    for (const id of pending) {
      window.postMessage({
        channel: RES_CHANNEL,
        payload: { type: 'TCB_FETCH_ERROR', id, error: 'MV3 bridge background port disconnected' },
      }, '*');
    }
    pending.clear();
  });
  port = connected;
  return connected;
}

window.addEventListener('message', (ev) => {
  if (ev.source !== window) return;
  const data = ev.data;
  if (!data || data.channel !== REQ_CHANNEL || !data.payload) return;
  const msg = data.payload;
  if (typeof msg.id !== 'string') return;

  if (msg.type === 'TCB_FETCH_START') {
    pending.add(msg.id);
  } else if (msg.type === 'TCB_FETCH_ABORT') {
    pending.delete(msg.id);
  }

  try {
    ensurePort().postMessage(msg);
  } catch (err) {
    pending.delete(msg.id);
    window.postMessage({
      channel: RES_CHANNEL,
      payload: {
        type: 'TCB_FETCH_ERROR',
        id: msg.id,
        error: err instanceof Error ? err.message : 'Failed to reach MV3 background worker',
      },
    }, '*');
  }
});
