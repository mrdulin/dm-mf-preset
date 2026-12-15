---
"@d-matrix/mf-preset": patch
---

`sync:cert` 冲突判定改为结构化问题类型，不再依赖中文提示子串；`templates/rspack.config.js` 补齐必填的 `buildMode`；缺少本地证书时的报错改为引导通过 `mf sync:cert` 分发；更新 ADR-0010 注记与文档，明确本地源码模块（store/history）不进入 MF shared，对齐宿主 ADR 0062 的 exposes 直连契约。
