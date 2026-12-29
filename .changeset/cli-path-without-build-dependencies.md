---
"@d-matrix/mf-preset": patch
---

CLI 路径不加载构建依赖：`doctor` / `gen:cert` / `sync:cert` 不再间接引入 `@rspack/core`、`@module-federation/enhanced`、`postcss`；文档中的免安装调用改为 `npx @d-matrix/mf-preset <命令>`。
