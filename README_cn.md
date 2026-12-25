# Tavern-CORS-Bridge

[English](./README.md)

中立、无外壳绑定的通用跨域与宿主能力桥，对外统一暴露标准化的 `window.__HOST_BRIDGE__` 运行时契约。

## 四位一体构建产物（通过 CI 或 `npm run build` 生成）

1. **浏览器扩展 MV3** (`dist/mv3/` / `Tavern-CORS-Bridge-mv3.zip`)：支持 Chrome / Edge / Firefox，后台 Service Worker 原生 `fetch` 跨域并支持 SSE 流式透传。
2. **油猴脚本** (`dist/Tavern-CORS-Bridge.user.js`)：基于 Tampermonkey / Violentmonkey / ScriptCat 的 `GM_xmlhttpRequest` 特权跨域桥，支持 SSE 流式（`onprogress`）。
3. **同构助手脚本** (`dist/tavern-helper/index.js`)：自动探测并组合最优传输链：
   - 宿主原生桥（`host-native`，自动透传 HTTP 与可选隔离 `webview` 原语）
   - 浏览器扩展桥（`mv3-extension`）
   - 油猴特权桥（`gm-xmlhttprequest`）
   - 无状态跨域代理（`stateless-proxy`，统一走 `POST /v1/proxy` JSON 协议）
   - 浏览器直连（`direct-fetch`）
4. **原生酒馆扩展** (`dist/st-extension/` / `Tavern-CORS-Bridge-st-extension.zip`)：可装入 SillyTavern / Luker / PureLuker，自动挂载 `window.__HOST_BRIDGE__` 并提供深色设置与 `/v1/health` 探活面板。

## 中立运行时契约（`window.__HOST_BRIDGE__`）

- `fetch(input, init?) -> Promise<Response>`（恒返回标准 Web `Response`）
- `request({ url, method?, headers?, bodyBase64?, timeoutMs? }) -> Promise<BridgeResponse>`
- `webview`：可选宿主多 WebView 能力透传（`isSupported`、`isEnabled`、`open`、`show`、`hide`、`close`、`injectScript`、`postMessage`、`onMessage`、`list`）
- `capabilities() -> { cors: boolean, crossOriginHttp: boolean, customHeaders: boolean, streaming: boolean, webview: boolean, transport: string }`

## 开发与验证

```bash
npm install
npm run verify
```

## 许可证

`AGPL-3.0-only`
