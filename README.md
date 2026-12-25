# Tavern-CORS-Bridge

[中文文档](./README_cn.md)

Shell-agnostic universal CORS & host capability bridge exposing a neutral `window.__HOST_BRIDGE__` runtime contract.

## Artifacts (Built via CI / `npm run build`)

1. **Userscript** (`dist/Tavern-CORS-Bridge.user.js`): Privileged `GM_xmlhttpRequest` transport for Tampermonkey / Violentmonkey / ScriptCat.
2. **Helper Script** (`dist/tavern-helper/index.js`): Isomorphic script that discovers and composes the best available transport chain:
   - Existing `host-native` bridge (HTTP + optional isolated `webview` capability pass-through)
   - `gm-xmlhttprequest` userscript bridge
   - Stateless CORS proxy
   - Direct `fetch` fallback

## Neutral Runtime Contract (`window.__HOST_BRIDGE__`)

- `fetch(input, init?) -> Promise<Response>`
- `request({ url, method?, headers?, bodyBase64?, timeoutMs? }) -> Promise<BridgeResponse>`
- `webview`: optional host multi-WebView capability pass-through (`isSupported`, `isEnabled`, `open`, `show`, `hide`, `close`, `injectScript`, `postMessage`, `onMessage`, `list`)
- `capabilities() -> { cors: boolean, webview: boolean, transport: string }`

## Development

```bash
npm install
npm run verify
```

## License

`AGPL-3.0-only`
