import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createIsomorphicBridge, installHelperBridge } from '../src/tavern-helper-entry.js';
import { bytesToBase64, createNoopWebViewCapability } from '../src/core.js';

function resetGlobals() {
  const g = globalThis as any;
  delete g.__HOST_BRIDGE__;
  vi.restoreAllMocks();
}

describe('Tavern-CORS-Bridge neutral host bridge', () => {
  beforeEach(resetGlobals);

  it('falls back to direct-fetch and reports webview unsupported when no host bridge exists', async () => {
    const mockFetch = vi.fn(async () => new Response('ok-direct', { status: 200 }));
    vi.stubGlobal('fetch', mockFetch);

    const api = installHelperBridge();
    expect(api.transport).toBe('direct-fetch');
    expect(api.capabilities()).toEqual({
      cors: false,
      crossOriginHttp: false,
      customHeaders: false,
      streaming: true,
      webview: false,
      transport: 'direct-fetch',
    });
    const res = await api.fetch('https://example.com/ping');
    expect(await res.text()).toBe('ok-direct');
    expect((globalThis as any).__HOST_BRIDGE__).toBe(api);
  });

  it('preserves and composes an existing host-native bridge and its webview capability', async () => {
    const g = globalThis as any;
    const openSpy = vi.fn(async () => {});
    const hostWv = {
      ...createNoopWebViewCapability(),
      isSupported: () => true,
      isEnabled: () => true,
      open: openSpy,
    };
    g.__HOST_BRIDGE__ = {
      version: 1,
      transport: 'host-native',
      fetch: vi.fn(async () => new Response('ok-native', { status: 200 })),
      request: vi.fn(async () => ({
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'text/plain' },
        bodyBase64: bytesToBase64(new TextEncoder().encode('ok-native')),
      })),
      webview: hostWv,
      capabilities: () => ({
        cors: true,
        crossOriginHttp: true,
        customHeaders: true,
        streaming: true,
        webview: true,
        transport: 'host-native',
      }),
    };

    const api = createIsomorphicBridge();
    expect(api.transport).toBe('host-native');
    expect(api.capabilities()).toEqual({
      cors: true,
      crossOriginHttp: true,
      customHeaders: true,
      streaming: true,
      webview: true,
      transport: 'host-native',
    });
    const res = await api.fetch('https://example.com/native');
    expect(await res.text()).toBe('ok-native');
    await api.webview.open('w1', 'https://example.com');
    expect(openSpy).toHaveBeenCalledWith('w1', 'https://example.com');
  });

  it('coerces legacy SmartFetchResponse objects into standard Web Responses', async () => {
    const g = globalThis as any;
    g.__HOST_BRIDGE__ = {
      version: 1,
      transport: 'host-native',
      fetch: vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: { 'content-type': 'text/plain' },
        bodyBytes: new TextEncoder().encode('from-legacy'),
      })),
      webview: createNoopWebViewCapability(),
      capabilities: () => ({ cors: false, webview: false, transport: 'host-native' }),
    };

    const api = createIsomorphicBridge();
    expect(api.capabilities().cors).toBe(false);
    const res = await api.fetch('https://example.com/legacy');
    expect(res).toBeInstanceOf(Response);
    expect(await res.text()).toBe('from-legacy');
  });

  it('preserves an existing userscript gm-xmlhttprequest bridge', async () => {
    const g = globalThis as any;
    g.__HOST_BRIDGE__ = {
      version: 1,
      transport: 'gm-xmlhttprequest',
      request: vi.fn(async () => ({
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        bodyBase64: bytesToBase64(new TextEncoder().encode('{"ok":true}')),
      })),
      webview: createNoopWebViewCapability(),
      capabilities: () => ({ cors: true, webview: false, transport: 'gm-xmlhttprequest' }),
    };

    const api = createIsomorphicBridge();
    expect(api.transport).toBe('gm-xmlhttprequest');
    const res = await api.fetch('https://example.com/api');
    expect(await res.json()).toEqual({ ok: true });
  });

  it('uses standard POST /v1/proxy JSON protocol when proxyUrl is configured', async () => {
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const spec = JSON.parse(String(init?.body || '{}'));
      return new Response(`proxied:${url}->${spec.method}:${spec.url}`, { status: 200 });
    });
    vi.stubGlobal('fetch', mockFetch);

    const api = createIsomorphicBridge({ proxyUrl: 'https://proxy.example.com/' });
    expect(api.transport).toBe('stateless-proxy');
    expect(api.capabilities().cors).toBe(true);
    const res = await api.fetch('https://target.example.com/data', {
      method: 'POST',
      headers: { 'X-Test': '1' },
      body: '{"hello":"world"}',
    });
    expect(await res.text()).toBe('proxied:https://proxy.example.com/v1/proxy->POST:https://target.example.com/data');
    expect(mockFetch).toHaveBeenCalledWith(
      'https://proxy.example.com/v1/proxy',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
