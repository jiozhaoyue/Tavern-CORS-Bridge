import type { HostBridgeApi } from './core.js';

export interface LlmOffloadConfig {
  enabled: boolean;
  patterns: string[];
}

const STORAGE_KEY = 'tcb_llm_offload_v1';
const DEFAULT_PATTERNS = ['.invalid'];
const HOOK_FLAG = '__TCB_LLM_OFFLOAD_INSTALLED__';

const STRIP_KEYS = new Set([
  'chat_completion_source',
  'custom_url',
  'reverse_proxy',
  'proxy_password',
  'api_key',
  'custom_prompt_post_processing',
  'custom_include_body',
  'custom_exclude_body',
  'custom_include_headers',
  'network_proxy',
  'stream_openai',
]);

export function readOffloadConfig(): LlmOffloadConfig {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        enabled: parsed?.enabled !== false,
        patterns: Array.isArray(parsed?.patterns) && parsed.patterns.length > 0
          ? parsed.patterns.map((s: unknown) => String(s).trim()).filter(Boolean)
          : [...DEFAULT_PATTERNS],
      };
    }
  } catch { /* ignore storage errors */ }
  return { enabled: true, patterns: [...DEFAULT_PATTERNS] };
}

export function saveOffloadConfig(cfg: Partial<LlmOffloadConfig>): LlmOffloadConfig {
  const cur = readOffloadConfig();
  const next: LlmOffloadConfig = {
    enabled: cfg.enabled ?? cur.enabled,
    patterns: cfg.patterns ? cfg.patterns.map((s) => s.trim()).filter(Boolean) : cur.patterns,
  };
  if (next.patterns.length === 0) next.patterns = [...DEFAULT_PATTERNS];
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch { /* ignore storage errors */ }
  return next;
}

export function isVirtualInvalidHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'invalid' || host.endsWith('.invalid');
  } catch {
    return false;
  }
}

export function matchesOffloadTarget(rawUrl: string, patterns: string[]): boolean {
  if (!rawUrl) return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  const full = parsed.toString().toLowerCase();
  for (const p of patterns) {
    const pat = p.trim().toLowerCase();
    if (!pat) continue;
    if (pat === '*') return true;
    if (pat.startsWith('.')) {
      if (host === pat.slice(1) || host.endsWith(pat)) return true;
    } else if (pat.includes('://')) {
      if (full.startsWith(pat)) return true;
    } else if (host === pat || host.endsWith(`.${pat}`)) {
      return true;
    }
  }
  return false;
}

function parseExtraHeaders(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (v !== undefined && v !== null) out[k] = String(v);
    }
    return out;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return out;
    if (trimmed.startsWith('{')) {
      try {
        return parseExtraHeaders(JSON.parse(trimmed));
      } catch { /* fall through to line parser */ }
    }
    for (const line of trimmed.split(/\r?\n/)) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k) out[k] = v;
      }
    }
  }
  return out;
}

function parseExtraBody(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch { /* ignore invalid json */ }
  }
  return {};
}

function extractTargetBase(body: Record<string, unknown>): string {
  const raw = body.custom_url || body.reverse_proxy || '';
  return typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
}

function buildOpenAiPayload(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    if (!STRIP_KEYS.has(k) && v !== undefined) out[k] = v;
  }
  const extra = parseExtraBody(body.custom_include_body);
  Object.assign(out, extra);
  const excl = body.custom_exclude_body;
  if (typeof excl === 'string' && excl.trim()) {
    for (const key of excl.split(/[\r\n,]+/).map((s) => s.trim()).filter(Boolean)) {
      delete out[key];
    }
  } else if (Array.isArray(excl)) {
    for (const key of excl) delete out[String(key)];
  }
  return out;
}

function getRequestPathname(input: RequestInfo | URL): string {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const base = typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
      ? window.location.origin
      : 'http://localhost';
    return new URL(raw, base).pathname;
  } catch {
    return '';
  }
}

async function readJsonBody(input: RequestInfo | URL, init?: RequestInit): Promise<Record<string, unknown> | null> {
  try {
    let raw = init?.body;
    if (raw === undefined && typeof input !== 'string' && !(input instanceof URL)) {
      raw = await input.clone().text();
    }
    if (typeof raw === 'string' && raw.trim().startsWith('{')) {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    }
  } catch { /* ignore non-JSON bodies */ }
  return null;
}

export function installLlmRouteOffload(
  getBridge: () => HostBridgeApi | null | undefined,
  targetGlobal: any = globalThis,
): boolean {
  if (!targetGlobal || typeof targetGlobal.fetch !== 'function') return false;
  if (targetGlobal[HOOK_FLAG]) return false;

  const origFetch: typeof fetch = targetGlobal.fetch.bind(targetGlobal);
  targetGlobal[HOOK_FLAG] = true;

  targetGlobal.fetch = async function tcbOffloadFetch(
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const method = (init?.method || (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET') || 'GET').toUpperCase();
    if (method !== 'POST') return origFetch(input, init);

    const pathname = getRequestPathname(input);
    const isGenerate = pathname.endsWith('/api/backends/chat-completions/generate');
    const isStatus = pathname.endsWith('/api/backends/chat-completions/status');
    const isTextGen = pathname.endsWith('/api/backends/text-completions/generate');
    if (!isGenerate && !isStatus && !isTextGen) return origFetch(input, init);

    const cfg = readOffloadConfig();
    if (!cfg.enabled) return origFetch(input, init);

    const body = await readJsonBody(input, init);
    if (!body) return origFetch(input, init);

    const baseUrl = extractTargetBase(body);
    if (!baseUrl || !matchesOffloadTarget(baseUrl, cfg.patterns)) {
      return origFetch(input, init);
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...parseExtraHeaders(body.custom_include_headers),
    };
    const apiKey = typeof body.api_key === 'string' && body.api_key.trim()
      ? body.api_key.trim()
      : typeof body.proxy_password === 'string' && body.proxy_password.trim()
        ? body.proxy_password.trim()
        : 'tcb-browser-offload';
    if (!Object.keys(headers).some((k) => k.toLowerCase() === 'authorization')) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const usePageFetch = isVirtualInvalidHost(baseUrl);
    const bridge = getBridge();
    const transportFetch: typeof fetch = usePageFetch
      ? origFetch
      : (bridge && typeof bridge.fetch === 'function' ? bridge.fetch.bind(bridge) : origFetch);

    if (isStatus) {
      const modelsUrl = baseUrl.endsWith('/models') ? baseUrl : `${baseUrl}/models`;
      return transportFetch(modelsUrl, {
        method: 'GET',
        headers: { Authorization: headers.Authorization },
        signal: init?.signal,
      });
    }

    const endpoint = isTextGen
      ? (baseUrl.endsWith('/completions') ? baseUrl : `${baseUrl}/completions`)
      : (baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`);
    const payload = buildOpenAiPayload(body);
    if (body.stream === true || body.stream_openai === true) {
      headers.Accept = 'text/event-stream';
    }

    return transportFetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: init?.signal,
    });
  };

  return true;
}
