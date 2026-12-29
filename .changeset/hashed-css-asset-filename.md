---
"@d-matrix/mf-preset": patch
---

子应用 `CssExtractRspackPlugin` 提取的 CSS 产物文件名改为 `[name].[contenthash:8].css`（如 `styles.<hash>.css`），避免 CDN 长期缓存无哈希的 `styles.css` 导致新 JS 与旧 CSS 错配；MF 运行时自动引用新文件名，消费方无需手改 `<link>`。
