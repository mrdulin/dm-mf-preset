---
status: accepted
---

# 0.5.0 直接发布，跳过 changeset version

0.5.0 的版本号随 `createSubAppRspackConfig` 一起提交进了 `package.json`，但 CHANGELOG 没有对应条目，`.changeset/subapp-full-config-factory.md` 也没有被 `changeset version` 消费。此处选择直接执行 `npm run release`（`changeset publish` 只比对 registry 版本，不依赖 changeset 是否被消费）发布 0.5.0，发布后手工补 CHANGELOG 并删除已消费的 changeset；不先跑 `changeset version`，因为它会把 0.5.0 升到 0.6.0。

## Why

子应用项目已把 `@d-matrix/mf-preset` pin 在 0.5.0，且 `rspack.config.js` 依赖 0.5.0 引入的 `createSubAppRspackConfig`——registry 上最高的 0.4.0 不导出该工厂，项目当前处于「声明 0.5.0、锁文件 0.3.2、node_modules 0.4.0」的不可用状态。若先跑 `changeset version`，未消费的 minor changeset 会把版本推到 0.6.0，还需回头改消费方的 pin，为一次本已写好的版本号增加无谓改动面和同步成本。CHANGELOG 缺口与 changeset 残留属于文档一致性问题，发布后补齐即可，不影响产物内容（`files` 不含 CHANGELOG 与 `.changeset/`）。

## Considered Options

- **先跑 `changeset version` 再发布 0.6.0**：拒绝，会凭空升 minor，并要求消费方同步改 pin；0.5.0 的版本号与功能提交已一体，没有再 bump 的理由。
- **降低版本号到 0.4.x 或复用已发布版本**：拒绝，0.4.0 不导出工厂，消费方配置无法加载；回退到 `extends` 骨架违背 ADR 0006。
- **删除 changeset 后直接 `npm publish`**：拒绝，`npm publish` 不加载 `.env`，且 ADR 0001 约定 token 经环境变量注入而非直写 npmrc；沿用 `npm run release` 保持发布入口唯一。

## Consequences

- 发布后 0.5.0 可见于 registry，`@d-matrix/mf-preset@0.5.0` 的 `dependencies` 含 `@module-federation/enhanced@2.9.4` 与全部 loader，消费方无需再自行安装这些构建依赖。
- CHANGELOG 的 0.5.0 条目与删除 changeset 是人工补齐步骤，未走 `changeset version` 自动化；后续版本若再走标准 changeset 流程，CHANGELOG 将从此条目继续。
- 消费方的锁文件同步与依赖清理不在本次发布范围，需在确认 0.5.0 可见后单独进行。
