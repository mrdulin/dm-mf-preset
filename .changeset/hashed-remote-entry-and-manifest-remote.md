---
"@d-matrix/mf-preset": minor
---

子应用 `remoteEntry` 改为 `remoteEntry.[contenthash:8].js`，宿主 remote 改为读取不缓存的 `mf-manifest.json`（生产 `/quote-web/mf-manifest.json`，本地指向宿主 dev server 的同名文件），不再硬编码 `hostRemoteEntry.js`。入口内容变化才换文件名，避免 CDN 长期缓存旧入口；需与宿主及各子应用同批发布。
