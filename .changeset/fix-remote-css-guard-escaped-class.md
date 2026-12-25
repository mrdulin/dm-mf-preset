---
"@d-matrix/mf-preset": patch
---

`remote-css-guard` 的 `CLASS_TOKEN` 支持 `\\.` 转义，修复生产 CSS Module 类名（如 `.\+xppZXTsbN8SiQCxgkVYiQ\=\=`）被误判为裸元素选择器导致 remote 构建失败的问题。
