import { installHelperBridge } from './tavern-helper-entry.js';
import { readOffloadConfig, saveOffloadConfig } from './llm-route-offload.js';

const PROXY_STORAGE_KEY = 'host_bridge_proxy_url_v1';
const PANEL_ID = 'tcb_st_extension_panel';

function readProxyUrl(): string {
  try {
    return globalThis.localStorage?.getItem(PROXY_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveProxyUrl(url: string): void {
  try {
    const clean = url.trim();
    if (clean) globalThis.localStorage?.setItem(PROXY_STORAGE_KEY, clean);
    else globalThis.localStorage?.removeItem(PROXY_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function mountStExtensionPanel(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(PANEL_ID)) return;

  const container =
    document.getElementById('extensions_settings2') ||
    document.getElementById('extensions_settings') ||
    document.body;
  if (!container) return;

  const api = installHelperBridge();
  const caps = api.capabilities();

  const root = document.createElement('div');
  root.id = PANEL_ID;
  root.className = 'tcb-ext-card';
  root.innerHTML = `
    <div class="tcb-ext-header">
      <strong>Tavern-CORS-Bridge</strong>
      <span class="tcb-ext-badge" id="tcb_ext_badge"></span>
    </div>
    <div class="tcb-ext-caps" id="tcb_ext_caps"></div>
    <div class="tcb-ext-row">
      <input id="tcb_proxy_url" class="text_pole" type="url" value="" placeholder="可选无状态代理 (如 https://proxy.example.com)" />
      <button id="tcb_proxy_save" class="menu_button" type="button">保存并应用</button>
      <button id="tcb_proxy_probe" class="menu_button" type="button">探活</button>
    </div>
    <div class="tcb-ext-row">
      <label><input id="tcb_offload_enabled" type="checkbox" /> 浏览器侧短路模型路由</label>
      <input id="tcb_offload_patterns" class="text_pole" type="text" value="" placeholder=".invalid, http://127.0.0.1:11434/v1" />
      <button id="tcb_offload_save" class="menu_button" type="button">保存规则</button>
    </div>
    <div id="tcb_ext_status" class="tcb-ext-status">已挂载 window.__HOST_BRIDGE__</div>
  `;
  const statusBadgeEl = root.querySelector<HTMLElement>('#tcb_ext_badge');
  if (statusBadgeEl) {
    statusBadgeEl.dataset.cors = String(Boolean(caps.crossOriginHttp));
    statusBadgeEl.textContent = String(caps.transport ?? '');
  }
  const initCapsEl = root.querySelector<HTMLElement>('#tcb_ext_caps');
  if (initCapsEl) {
    initCapsEl.textContent = `CrossOriginHTTP: ${caps.crossOriginHttp ? 'ON' : 'OFF'} · Streaming: ${caps.streaming ? 'ON' : 'OFF'} · WebView: ${caps.webview ? 'ON' : 'OFF'}`;
  }
  const initInputEl = root.querySelector<HTMLInputElement>('#tcb_proxy_url');
  if (initInputEl) initInputEl.value = readProxyUrl();
  const initOffloadEl = root.querySelector<HTMLInputElement>('#tcb_offload_enabled');
  if (initOffloadEl) initOffloadEl.checked = Boolean(readOffloadConfig().enabled);
  container.appendChild(root);

  const inputEl = root.querySelector<HTMLInputElement>('#tcb_proxy_url')!;
  const capsEl = root.querySelector<HTMLElement>('#tcb_ext_caps')!;
  const statusEl = root.querySelector<HTMLElement>('#tcb_ext_status')!;
  const badgeEl = root.querySelector<HTMLElement>('.tcb-ext-badge')!;

  const refreshView = (nextApi = installHelperBridge()) => {
    const c = nextApi.capabilities();
    badgeEl.textContent = c.transport;
    badgeEl.dataset.cors = String(c.crossOriginHttp);
    capsEl.textContent = `CrossOriginHTTP: ${c.crossOriginHttp ? 'ON' : 'OFF'} · Streaming: ${c.streaming ? 'ON' : 'OFF'} · WebView: ${c.webview ? 'ON' : 'OFF'}`;
  };

  root.querySelector('#tcb_offload_save')?.addEventListener('click', () => {
    const en = Boolean(root.querySelector<HTMLInputElement>('#tcb_offload_enabled')?.checked);
    const pats = (root.querySelector<HTMLInputElement>('#tcb_offload_patterns')?.value || '')
      .split(/[\r\n,]+/).map((s) => s.trim()).filter(Boolean);
    const saved = saveOffloadConfig({ enabled: en, patterns: pats });
    statusEl.textContent = `模型路由短路: ${saved.enabled ? '开启' : '关闭'} ()`;
  });

  root.querySelector('#tcb_proxy_save')?.addEventListener('click', () => {
    saveProxyUrl(inputEl.value);
    refreshView(installHelperBridge({ proxyUrl: inputEl.value.trim() }));
    statusEl.textContent = '配置已更新并重新挂载 __HOST_BRIDGE__';
  });

  root.querySelector('#tcb_proxy_probe')?.addEventListener('click', async () => {
    const url = inputEl.value.trim().replace(/\/+$/, '');
    if (!url) {
      refreshView();
      statusEl.textContent = `当前通道: ${api.transport}（未配置代理 URL）`;
      return;
    }
    const healthUrl = url.endsWith('/v1/health') ? url : url.endsWith('/v1') ? `${url}/health` : `${url}/v1/health`;
    statusEl.textContent = `正在探测 ${healthUrl}…`;
    try {
      const res = await fetch(healthUrl);
      if (res.ok) {
        statusEl.textContent = `代理在线 (HTTP ${res.status})`;
      } else {
        statusEl.textContent = `代理响应异常 (HTTP ${res.status})`;
      }
    } catch (err) {
      statusEl.textContent = `探测失败: ${err instanceof Error ? err.message : String(err)}`;
    }
  });
}

installHelperBridge();
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountStExtensionPanel, { once: true });
  } else {
    mountStExtensionPanel();
  }
}
