# Tavern-CORS-Bridge

[中文文档](./README_cn.md)

Shell-agnostic universal CORS & host capability bridge exposing a neutral `window.__HOST_BRIDGE__` runtime contract.

## 4-in-1 Artifacts (Built via CI / `npm run build`)

1. **Browser Extension MV3** (`dist/mv3/` / `Tavern-CORS-Bridge-mv3.zip`): Chrome / Edge / Firefox extension with background service worker cross-origin `fetch` and streaming SSE.
2. **Userscript** (`dist/Tavern-CORS-Bridge.user.js`): Privileged `GM_xmlhttpRequest` transport for Tampermonkey / Violentmonkey / ScriptCat with `onprogress` SSE streaming.
3. **Helper Script** (`dist/tavern-helper/index.js`): Isomorphic script that discovers and composes the best available transport chain:
   - Existing `host-native` bridge (HTTP + optional isolated `webview` capability pass-through)
   - `mv3-extension` browser extension bridge
   - `gm-xmlhttprequest` userscript bridge
   - Stateless CORS proxy (`POST /v1/proxy` JSON envelope)
   - Direct `fetch` fallback
4. **Native Tavern Extension** (`dist/st-extension/` / `Tavern-CORS-Bridge-st-extension.zip`): Installable SillyTavern / Luker / PureLuker extension mounting `window.__HOST_BRIDGE__` with a dark-theme settings & `/v1/health` probe panel.

## Neutral Runtime Contract (`window.__HOST_BRIDGE__`)

- `fetch(input, init?) -> Promise<Response>` (always resolves to a standard Web `Response`)
- `request({ url, method?, headers?, bodyBase64?, timeoutMs? }) -> Promise<BridgeResponse>`
- `webview`: optional host multi-WebView capability pass-through (`isSupported`, `isEnabled`, `open`, `show`, `hide`, `close`, `injectScript`, `postMessage`, `onMessage`, `list`)
- `capabilities() -> { cors: boolean, crossOriginHttp: boolean, customHeaders: boolean, streaming: boolean, webview: boolean, transport: string }`

## Development

```bash
npm install
npm run verify
```

## License

`AGPL-3.0-only`
