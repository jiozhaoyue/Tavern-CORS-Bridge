# Tavern-CORS-Bridge

[English](./README.md) | **简体中文**

基于同一套 TypeScript 核心构建的同构跨域桥，统一服务 **PureLuker**、**PureTavern**、**原版 SillyTavern**、**Luker** 与 **ST-pack-transfer**。

## 同构双产物

1. **油猴脚本（`dist/Tavern-CORS-Bridge.user.js`）**
   - 基于 Tampermonkey `GM_xmlhttpRequest` 提供特权跨域能力，向页面暴露 `window.__TAVERN_CORS_BRIDGE__`。
   - 直接打通局域网迁移、WebDAV、Git OAuth、TTS、生图接口与 Search Tools，无需自建中转后端。
2. **酒馆助手同构版（`dist/tavern-helper/index.js`）**
   - 遵循 `StageDog/tavern_helper_template` 规范，支持 jsDelivr 一行导入与免刷新热更新。
   - 自动探测并按优先级中继：**薄壳原生桥 → 油猴桥 → 无状态代理 → 直连**。

## 酒馆助手一行导入（jsDelivr）

```js
import 'https://cdn.jsdelivr.net/gh/jiozhaoyue/Tavern-CORS-Bridge@main/dist/tavern-helper/index.js';
```

## 本地构建与验证

```bash
npm install
npm run verify
```

## 开源协议

`AGPL-3.0-only`
