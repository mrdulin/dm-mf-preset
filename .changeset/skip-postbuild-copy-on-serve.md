---
"@d-matrix/mf-preset": patch
---

修复 `remote` + `serve`（`dev:remote`）构建时拷贝 `postbuild.js` 触发 `ENOENT: no such file or directory, open '<app>/main/dist/postbuild.js'` 的问题：`serve` 产物在内存文件系统，磁盘产物目录不存在，拷贝插件在 `serve` 下不再注册，只在真实构建写盘时交付发布脚本。
