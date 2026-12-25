# Tavern-CORS-Bridge

**English** | [简体中文](./README_cn.md)

Isomorphic CORS bridge built from a single TypeScript codebase for **PureLuker**, **PureTavern**, **SillyTavern**, **Luker**, and **ST-pack-transfer**.

## Dual Build Artifacts

1. **Tampermonkey Userscript (`dist/Tavern-CORS-Bridge.user.js`)**
   - Uses `GM_xmlhttpRequest` to expose privileged cross-origin networking via `window.__TAVERN_CORS_BRIDGE__`.
   - Unlocks LAN transfers, WebDAV, GitHub OAuth, TTS, image generation APIs, and web search tools directly from browser or single-file HTML sessions.
2. **TavernHelper Script (`dist/tavern-helper/index.js`)**
   - Follows the `StageDog/tavern_helper_template` ESM convention (supports jsDelivr one-line import and refresh-free hot reload).
   - Auto-detects and relays requests in strict priority order:
     1. Thin Shell Native Bridge (`window.__PURELUKER_SMART_FETCH__` / Tauri `proxy_http`)
     2. Tampermonkey Userscript (`window.__TAVERN_CORS_BRIDGE__`)
     3. Stateless Proxy (optional user-configured proxy URL)
     4. Direct `fetch()`

## One-Line TavernHelper Import (jsDelivr)

```js
import 'https://cdn.jsdelivr.net/gh/jiozhaoyue/Tavern-CORS-Bridge@main/dist/tavern-helper/index.js';
```

## Runtime Contract (`window.__TAVERN_CORS_BRIDGE__`)

```ts
interface TavernCorsBridgeApi {
  version: string;
  transport: string;
  fetch(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number; proxyUrl?: string }): Promise<{
    status: number;
    headers: Record<string, string>;
    bodyBase64?: string;
    bodyText?: string;
    transport?: string;
  }>;
  probe(): { ok: boolean; transport: string; version: string; chain?: string[] };
}
```

## Development

```bash
npm install
npm run verify
```

## License

`AGPL-3.0-only`
