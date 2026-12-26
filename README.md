# Tavern-CORS-Bridge

[简体中文](./README_cn.md)

Shell-agnostic universal CORS transport & client-side LLM route offloader exposing a neutral `window.__HOST_BRIDGE__` runtime contract.

## Highlight: Public VPS Tavern -> Local / LAN Ollama, llama.cpp & Local Proxies (Zero Tunneling, Zero CORS)

1. **Public VPS Luker / SillyTavern talking directly to your local `127.0.0.1` / LAN inference server**
   - Normally, a public VPS cannot reach `127.0.0.1:11434` or a LAN GPU box behind NAT.
   - With Tavern-CORS-Bridge **Client-Side LLM Route Offload**, **all character cards, worldbooks, chat logs, presets, and plugins stay on your VPS backend disk as usual**. When you generate a reply, TCB intercepts `/api/backends/chat-completions/generate`, `/status`, and `/api/backends/text-completions/generate` inside your browser before they hit the VPS, and forwards them directly from your local browser via `GM_xmlhttpRequest` (Userscript) or MV3 background service worker straight to your local Ollama / llama.cpp / local proxy—streaming SSE back to the UI with **zero port forwarding, zero tunneling, and zero CORS errors**.
2. **Any Luker / SillyTavern deployment -> Browser-intercepted `.invalid` virtual endpoints**
   - By default, offload rules match RFC 2606 `.invalid` hosts and delegate to pre-existing `document_start` page `fetch` hooks without modifying the backend or running a local relay daemon.
3. **Cross-origin iframe ready**
   - MV3 `content_scripts` enable `all_frames: true` so embedded cross-origin iframes receive `window.__HOST_BRIDGE__` and route offloading seamlessly.

## 4-in-1 Artifacts (Built via CI / `npm run build`)

1. **Browser Extension MV3** (`dist/mv3/` / `Tavern-CORS-Bridge-mv3.zip`): Chrome / Edge / Firefox extension with background service worker cross-origin `fetch`, streaming SSE, `all_frames: true`, and LLM route offload.
2. **Userscript** (`dist/Tavern-CORS-Bridge.user.js`): Privileged `GM_xmlhttpRequest` transport for Tampermonkey / Violentmonkey / ScriptCat with `onprogress` SSE streaming and LLM route offload.
3. **Helper Script** (`dist/tavern-helper/index.js`): Isomorphic script discovering and composing the best transport chain (`host-native` -> `mv3-extension` -> `gm-xmlhttprequest` -> stateless `POST /v1/proxy` -> `direct-fetch`) with automatic LLM route offload.
4. **Native Tavern Extension** (`dist/st-extension/` / `Tavern-CORS-Bridge-st-extension.zip`): Installable UI extension with dark-theme controls for toggling browser-side LLM route offload, editing match patterns (default `.invalid`, add `http://127.0.0.1:11434`, LAN IPs, or `*`), and probing `/v1/health`.

## Neutral Runtime Contract (`window.__HOST_BRIDGE__`)

- `fetch(input, init?) -> Promise<Response>` (always resolves to a standard Web `Response`)
- `webview`: optional host multi-WebView capability pass-through (`isSupported`, `isEnabled`, `open`, `show`, `hide`, `close`, `injectScript`, `postMessage`, `onMessage`, `list`)
- `capabilities() -> { crossOriginHttp: boolean, customHeaders: boolean, streaming: boolean, webview: boolean, transport: string }`

## Development

```bash
npm install
npm run verify
```

## License

`AGPL-3.0-only`
