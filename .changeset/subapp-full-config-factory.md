---
'@d-matrix/mf-preset': minor
---

新增 `createSubAppRspackConfig`：子应用只需声明 `devHosts`、`uniqueName`、`mfName`，构建、MF、本地开发与发布期配置全部由 preset 生成；发布脚本随产物交付，调用方式不变。删除已废弃的 `rspack.base` extends 入口。
