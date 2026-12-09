---
status: superseded by ADR-0004
---

# 通用配置骨架与 MF 工厂并列，不扩展 createMFRspackConfig

通用配置骨架以新增的 `createCommonRspackConfig(options)` 提供，与现有 `createMFRspackConfig` 并列；调用方沿用模板现有的 `Object.assign(通用配置, MF配置)` 模式合并，`plugins` 数组按通用在前、MF 在后的顺序展开。拒绝扩展 `createMFRspackConfig`：其名字与职责本就只覆盖 MF，且宿主作为事实标准不调用它；拒绝只更新模板：模板复制没有版本化升级能力，无法让存量子应用跟进。

## Considered Options

- **扩展 `createMFRspackConfig` 返回完整配置**：拒绝，MF 与通用职责耦合，名字误导。
- **只更新 `templates/rspack.config.js`**：拒绝，新应用能拿到骨架，存量应用无法随包升级。
