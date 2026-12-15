---
"@d-matrix/mf-preset": patch
---

`LOCAL_DEV_HOSTS` 改为只从应用根 `.env` 读取，与证书工具链的单一来源一致；`serve` 不再由工厂写入 `NODE_TLS_REJECT_UNAUTHORIZED`，改由调用方脚本显式设置；移除 `MF_CSS_TARGETS` 覆盖入口，`.css` 链、scss 链与压缩器共用固定的 `CSS_TARGETS` 常量。
