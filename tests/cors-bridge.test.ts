import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createIsomorphicBridge, installHelperBridge } from '../src/tavern-helper-entry.js';
import { createNoopWebViewCapability } from '../src/core.js';
import { installLlmRouteOffload, matchesOffloadTarget, saveOffloadConfig } from '../src/llm-route-offload.js';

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
      webview: hostWv,
      capabilities: () => ({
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

  it('preserves an existing userscript gm-xmlhttprequest bridge', async () => {
    const g = globalThis as any;
    g.__HOST_BRIDGE__ = {
      version: 1,
      transport: 'gm-xmlhttprequest',
      fetch: vi.fn(async () => new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })),
      webview: createNoopWebViewCapability(),
      capabilities: () => ({
        crossOriginHttp: true,
        customHeaders: true,
        streaming: true,
        webview: false,
        transport: 'gm-xmlhttprequest',
      }),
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
    expect(api.capabilities().crossOriginHttp).toBe(true);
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

describe('Tavern-CORS-Bridge client-side LLM route offload', () => {
  beforeEach(() => {
    const g = globalThis as any;
    delete g.__HOST_BRIDGE__;
    delete g.__TCB_LLM_OFFLOAD_INSTALLED__;
    vi.restoreAllMocks();
  });

  it('matches .invalid virtual domains by default and custom URL prefixes', () => {
    expect(matchesOffloadTarget('https://virtual-bridge.invalid/v1', ['.invalid'])).toBe(true);
    expect(matchesOffloadTarget('https://api.openai.com/v1', ['.invalid'])).toBe(false);
    expect(matchesOffloadTarget('http://127.0.0.1:11434/v1', ['.invalid', 'http://127.0.0.1:11434'])).toBe(true);
    expect(matchesOffloadTarget('https://anything.example/v1', ['*'])).toBe(true);
  });

  it('offloads /api/backends/chat-completions/generate for .invalid targets to pre-existing page fetch (preserving document_start hooks)', async () => {
    const seen: Array<{ url: string; init?: RequestInit }> = [];
    const pageFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push({ url: String(input), init });
      return new Response('data: {"choices":[{"delta":{"content":"hi"}}]}\n\n', {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    });
    const fakeGlobal: any = { fetch: pageFetch };
    const bridgeFetch = vi.fn(async () => new Response('wrong-transport', { status: 500 }));
    installLlmRouteOffload(() => ({ fetch: bridgeFetch } as any), fakeGlobal);

    const res = await fakeGlobal.fetch('/api/backends/chat-completions/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_completion_source: 'custom',
        custom_url: 'https://virtual-bridge.invalid/v1',
        model: 'gemini-2.5-pro',
        stream: true,
        messages: [{ role: 'user', content: 'hello' }],
      }),
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('"content":"hi"');
    expect(bridgeFetch).not.toHaveBeenCalled();
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe('https://virtual-bridge.invalid/v1/chat/completions');
    const sentBody = JSON.parse(String(seen[0].init?.body));
    expect(sentBody.model).toBe('gemini-2.5-pro');
    expect(sentBody.custom_url).toBeUndefined();
    expect(sentBody.chat_completion_source).toBeUndefined();
  });

  it('offloads real cross-origin/local URLs via bridge.fetch when matched, and passes through non-matched routes', async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    });
    saveOffloadConfig({ enabled: true, patterns: ['.invalid', 'http://127.0.0.1:11434'] });

    const pageFetch = vi.fn(async () => new Response('backend-ok', { status: 200 }));
    const bridgeFetch = vi.fn(async (url: RequestInfo | URL) => new Response("cors-ok:" + String(url), { status: 200 }));
    const fakeGlobal: any = { fetch: pageFetch };
    installLlmRouteOffload(() => ({ fetch: bridgeFetch } as any), fakeGlobal);

    const r1 = await fakeGlobal.fetch('/api/backends/chat-completions/status', {
      method: 'POST',
      body: JSON.stringify({ custom_url: 'http://127.0.0.1:11434/v1' }),
    });
    expect(await r1.text()).toBe('cors-ok:http://127.0.0.1:11434/v1/models');

    const r2 = await fakeGlobal.fetch('/api/chats/save', {
      method: 'POST',
      body: JSON.stringify({ ch_name: 'test' }),
    });
    expect(await r2.text()).toBe('backend-ok');
  });
});
