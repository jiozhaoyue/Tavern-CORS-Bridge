import { describe, it, expect, beforeEach, vi } from 'vitest';
import { parseRawHeaders, arrayBufferToBase64, base64ToUint8Array, saveConfiguredProxyUrl } from '../src/core.js';
import { detectTransportChain, relayFetch, initTavernCorsBridge } from '../src/tavern-helper-entry.js';

function cleanGlobals() {
  const g = globalThis as any;
  delete g.__TAVERN_CORS_BRIDGE__;
  delete g.__PURELUKER_CORS_BRIDGE__;
  delete g.__TAVERN_CORS_BRIDGE_RELAY__;
  delete g.__PURELUKER_SMART_FETCH__;
  delete g.__TAURI__;
  saveConfiguredProxyUrl('');
}

describe('Tavern-CORS-Bridge core & relay', () => {
  beforeEach(() => {
    cleanGlobals();
    vi.restoreAllMocks();
  });

  it('parses raw HTTP headers case-insensitively', () => {
    const h = parseRawHeaders('Content-Type: application/json\r\nX-Custom: abc\nX-Custom: def');
    expect(h['content-type']).toBe('application/json');
    expect(h['x-custom']).toBe('abc, def');
  });

  it('round-trips binary payloads through base64', () => {
    const src = new Uint8Array([0, 1, 127, 128, 255, 42]);
    const b64 = arrayBufferToBase64(src);
    expect(Array.from(base64ToUint8Array(b64))).toEqual(Array.from(src));
  });

  it('resolves transport priority: thin-shell-native > gm-xmlhttprequest > stateless-proxy > direct-fetch', async () => {
    const g = globalThis as any;
    expect(detectTransportChain()).toEqual(['direct-fetch']);

    g.__TAVERN_CORS_BRIDGE__ = {
      version: '1.0.0',
      transport: 'gm-xmlhttprequest',
      fetch: vi.fn(async () => ({ status: 201, headers: { 'x-src': 'gm' }, bodyText: 'gm-ok' })),
      probe: () => ({ ok: true, transport: 'gm-xmlhttprequest', version: '1.0.0' }),
    };
    expect(detectTransportChain()).toEqual(['gm-xmlhttprequest', 'direct-fetch']);

    const gmRes = await relayFetch('https://example.com/gm');
    expect(gmRes.status).toBe(201);
    expect(gmRes.transport).toBe('gm-xmlhttprequest');

    g.__PURELUKER_SMART_FETCH__ = vi.fn(async () => ({
      status: 200,
      headers: { 'x-src': 'native' },
      bodyBytes: new Uint8Array([104, 105]),
    }));
    expect(detectTransportChain()).toEqual(['thin-shell-native', 'gm-xmlhttprequest', 'direct-fetch']);

    const nativeRes = await relayFetch('https://example.com/native');
    expect(nativeRes.status).toBe(200);
    expect(nativeRes.transport).toBe('thin-shell-native');
    expect(nativeRes.bodyBase64).toBe(btoa('hi'));
  });

  it('uses stateless proxy when configured and no privileged bridge exists', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('proxied', { status: 202, headers: { 'x-proxy': '1' } }),
    );
    const res = await relayFetch('http://192.168.1.50:8000/ping', {
      proxyUrl: 'https://proxy.example.workers.dev',
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://proxy.example.workers.dev/?url=http%3A%2F%2F192.168.1.50%3A8000%2Fping',
      expect.any(Object),
    );
    expect(res.status).toBe(202);
    expect(res.transport).toBe('stateless-proxy');
  });

  it('attaches relay API idempotently for TavernHelper hot-reload', () => {
    const api = initTavernCorsBridge();
    expect(api.probe().ok).toBe(true);
    expect((globalThis as any).__TAVERN_CORS_BRIDGE__).toBe(api);
  });
});
