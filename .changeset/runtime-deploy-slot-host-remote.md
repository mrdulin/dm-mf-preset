---
"@d-matrix/mf-preset": minor
---

子应用宿主 remote 改为在运行时按宿主页面 `window.SUBPATH` 注入的部署槽解析为 `/<部署槽>/mf-manifest.json`（如 RC 指向 `/quote-web-rc/mf-manifest.json`），不再写死 `/quote-web/`。`window.SUBPATH` 缺失、仍为占位符 `SUBPATH_OVERRIDE` 或不是路径段安全字符时保留构建期入口（prod 默认 `/quote-web/mf-manifest.json`，dev 仍为 `LOCAL_DEV_HOSTS` 推导的本地 host 地址）。需 preset 发版后各子应用升级并重建，RC / preview 槽才会指向同槽宿主 manifest。
