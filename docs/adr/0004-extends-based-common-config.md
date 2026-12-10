---
status: superseded by ADR-0006
---

# 通用配置骨架通过 rspack CLI extends 继承，而非工厂合并

通用配置骨架改为由 preset 导出一份可被 `@rspack/cli` 的 `extends` 直接继承的基础配置；应用侧不再手写 `Object.assign` 或展开插件数组。`extends` 只接受配置文件路径或包名；CLI 用 `rspack.util.cleverMerge` 递归合并对象、简单值以应用为准，但对数组是替换——只有应用自己的数组里写了 `'...'`，基础项才插入到该位置（含 `plugins` 与 `module.rules`，且不去重）。该能力自 rspack v1.3.0 引入，宿主 1.4.4 与子应用 1.7.12 均满足。这样应用侧无需合并胶水代码，代价是参数化差异必须换一种注入方式，且数组要显式写哨兵才能保留骨架。

## Considered Options

- **并列工厂 + 调用方合并**（ADR 0003）：被本 ADR 取代；`devServer` 覆盖关系靠调用顺序保证，易出错。
- **模板复制**：拒绝，存量子应用无法随包升级。
