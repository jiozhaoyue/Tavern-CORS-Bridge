# Tavern-CORS-Bridge

[English](./README.md)

宿主无关的通用浏览器跨域传输与模型路由短路桥接器，暴露中立 `window.__HOST_BRIDGE__` 运行时契约，提供 4 合 1 交付产物。

## 核心场景：公网 VPS 正版酒馆直连本机 / 内网服务（零公网穿透、零 CORS）

1. **公网 VPS 部署的正版 Luker / SillyTavern 直连本机 Ollama / llama.cpp / 本地反代**
   - 正常情况下，公网服务器根本打不到你家内网的 `127.0.0.1:11434` 或局域网推理机。
   - 启用 Tavern-CORS-Bridge 的**浏览器侧模型路由短路（Client-Side LLM Route Offload）**后：**角色卡、世界书、聊天记录、预设与插件全部照常留在公网 VPS 的原版后端硬盘上**；当你发起对话时，模型请求（`/api/backends/chat-completions/generate`、`/status`、`/api/backends/text-completions/generate`）在离开浏览器前被 TCB 拦截，直接经本机浏览器的 `GM_xmlhttpRequest`（油猴）或 MV3 扩展后台直连你本机/内网的 Ollama、llama.cpp 或本地反代，流式 SSE 原样回传前端——**完全绕开公网穿透、frp/Tailscale 与 CORS 限制**。
2. **任意部署的正版 Luker / SillyTavern 直连浏览器虚拟 `.invalid` 桥接通道**
   - 默认规则自动匹配 RFC 2606 保留域（`.invalid`），命中后直接交由页面前置 `document_start` 钩子处理，无需修改原版后端或运行本地中继进程。
3. **跨源 iframe 支持**
   - MV3 扩展 `content_scripts` 默认启用 `all_frames: true`，嵌入异源 iframe 的前端页面同样可直接挂载 `window.__HOST_BRIDGE__` 与路由短路能力。

## 4 合 1 交付产物（`npm run build` / CI 自动构建）

1. **浏览器扩展 MV3**（`dist/mv3/` / `Tavern-CORS-Bridge-mv3.zip`）：Chrome / Edge / Firefox 扩展，后台 Service Worker 跨域 `fetch` + 流式 SSE + `all_frames: true` + 模型路由短路。
2. **油猴脚本**（`dist/Tavern-CORS-Bridge.user.js`）：Tampermonkey / Violentmonkey / ScriptCat 特权 `GM_xmlhttpRequest` 传输（`onprogress` 流式 SSE）+ 模型路由短路。
3. **酒馆助手脚本**（`dist/tavern-helper/index.js`）：同构探测并组合最佳传输链（`host-native` → `mv3-extension` → `gm-xmlhttprequest` → 无状态 `POST /v1/proxy` → `direct-fetch`），并自动安装模型路由短路器。
4. **原生酒馆扩展**（`dist/st-extension/` / `Tavern-CORS-Bridge-st-extension.zip`）：标准 SillyTavern / Luker 扩展，提供深色主题设置面板，支持实时开关「浏览器侧短路模型路由」、配置命中规则（默认 `.invalid`，可追加 `http://127.0.0.1:11434`、`http://192.168.` 或 `*`）与代理探活。

## 中立运行时契约（`window.__HOST_BRIDGE__`）

- `fetch(input, init?) -> Promise<Response>`（始终返回标准 Web `Response`，支持流式 `ReadableStream`）
- `webview`：可选宿主多 WebView 原语透传（`isSupported`, `isEnabled`, `open`, `show`, `hide`, `close`, `injectScript`, `postMessage`, `onMessage`, `list`）
- `capabilities() -> { crossOriginHttp: boolean, customHeaders: boolean, streaming: boolean, webview: boolean, transport: string }`

## 开发与校验

```bash
npm install
npm run verify
```

## 许可证

`AGPL-3.0-only`
