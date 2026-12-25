# Tavern-CORS-Bridge

[English](./README.md)

中立、无外壳绑定的通用跨域与宿主能力桥，对外统一暴露标准化的 `window.__HOST_BRIDGE__` 运行时契约。

## 构建产物（通过 CI 或 `npm run build` 生成）

1. **油猴脚本** (`dist/Tavern-CORS-Bridge.user.js`)：基于 Tampermonkey / Violentmonkey / ScriptCat 的 `GM_xmlhttpRequest` 特权跨域桥。
2. **同构助手脚本** (`dist/tavern-helper/index.js`)：自动探测并组合最优传输链：
   - 宿主原生桥（`host-native`，自动透传 HTTP 与可选隔离 `webview` 原语）
   - 油猴特权桥（`gm-xmlhttprequest`）
   - 无状态跨域代理（`stateless-proxy`）
   - 浏览器直连（`direct-fetch`）

## 中立运行时契约（`window.__HOST_BRIDGE__`）

- `fetch(input, init?) -> Promise<Response>`
- `request({ url, method?, headers?, bodyBase64?, timeoutMs? }) -> Promise<BridgeResponse>`
- `webview`：可选宿主多 WebView 能力透传（`isSupported`、`isEnabled`、`open`、`show`、`hide`、`close`、`injectScript`、`postMessage`、`onMessage`、`list`）
- `capabilities() -> { cors: boolean, webview: boolean, transport: string }`

## 开发与验证

```bash
npm install
npm run verify
```

## 许可证

`AGPL-3.0-only`
