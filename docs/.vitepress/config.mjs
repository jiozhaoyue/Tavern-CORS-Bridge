import { defineConfig } from 'vitepress';

export default defineConfig({
  base: '/Tavern-CORS-Bridge/',
  cleanUrls: true,
  lastUpdated: true,
  ignoreDeadLinks: true,
  rewrites(id) {
    if (id.endsWith('.en.md')) {
      return `en/${id.replace(/\.en\.md$/, '.md')}`;
    }
    return id;
  },
  locales: {
    root: {
      label: '简体中文',
      lang: 'zh-CN',
      title: 'Tavern-CORS-Bridge',
      description: '零后端纯前端酒馆跨域桥接油猴脚本与 MV3 扩展',
      themeConfig: {
        nav: [
          { text: '首页', link: '/' },
          { text: 'Releases', link: 'https://github.com/jiozhaoyue/Tavern-CORS-Bridge/releases' },
        ],
        sidebar: [{ text: '文档', items: [{ text: '概览与稳定脚本 URL', link: '/' }] }],
        socialLinks: [{ icon: 'github', link: 'https://github.com/jiozhaoyue/Tavern-CORS-Bridge' }],
        search: { provider: 'local' },
      },
    },
    en: {
      label: 'English',
      lang: 'en-US',
      link: '/en/',
      title: 'Tavern-CORS-Bridge',
      description: 'Zero-backend CORS bridge userscript & MV3 extension for Tavern frontends',
      themeConfig: {
        nav: [
          { text: 'Home', link: '/en/' },
          { text: 'Releases', link: 'https://github.com/jiozhaoyue/Tavern-CORS-Bridge/releases' },
        ],
        sidebar: [{ text: 'Docs', items: [{ text: 'Overview & Stable Script URLs', link: '/en/' }] }],
        socialLinks: [{ icon: 'github', link: 'https://github.com/jiozhaoyue/Tavern-CORS-Bridge' }],
        search: { provider: 'local' },
      },
    },
  },
});
