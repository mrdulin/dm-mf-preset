---
status: accepted
---

# 扩展共享依赖基线并改用兼容版本范围

`DEFAULT_SHARED` 在原有九项之外新增裸 `echarts`、`echarts-for-react`、`@d-matrix/icons-react` 与 `antdV4/` 前缀四项，且所有 `requiredVersion` 从精确版本改为 `^` 兼容范围。基线由 preset 单点定义，消费方升级 preset 后才获得新契约。

## Why

`echarts/` 是 MF 的模块请求前缀，只匹配 `echarts/core`、`echarts/charts` 等深路径，匹配不到裸请求 `echarts`；而 `echarts-for-react` 全量入口内部正是 `require("echarts")`，因此宿主与机构持仓各自打包一份完整 echarts。补上裸键并连 wrapper 一起共享，才能让两条入口复用同一实例。`antdV4/` 与既有 `antd/es/` 同构：dmui-v4 的 locale 来自 antd 4，三方各自 import 会造成多份 locale 模块。

精确 `requiredVersion` 等价于「必须完全相等」，任一应用单独升补丁版本就会静默破坏 singleton 共享并退化成双份包；`^` 范围允许补丁与小版本差异（`0.x` 包例外，`^0.100.0` 只锁补丁级），把漂移从静默变成可协商。

## Considered Options

- **只在宿主侧补裸 `echarts`**：拒绝，子应用仍自带完整 echarts，重复打包问题未解决。
- **给子应用开放 `shared` 覆盖参数**：拒绝，基线会散落到各应用；本次不改 `createSubAppRspackConfig` 的入参契约。
- **宿主 expose locale 模块、子应用改 import**：拒绝，需要更新 `@mf-types` 快照并改五处 import，收益不足以抵消改动面。
- **保留精确版本、改由 doctor 做跨仓版本校验**：拒绝，校验机制比范围策略复杂，且 doctor 目前并无 shared 版本一致性检查（宿主 ADR 0036 已修订，不再声称存在该告警）；先用 semver 范围解决根因。

## Consequences

- 裸 `echarts` 与 `echarts/` 前缀必须共存，分别覆盖全量入口与 tree-shaking 深路径；删掉任一个都会重新引入重复打包。
- 不引用 echarts 的消费方在 MF 2.9.x 下不会因配置本身构建失败；但仍可能通过传递依赖装到不同 echarts 版本，需在构建产物中关注版本告警。
- `@d-matrix/icons-react` 基线为 `0.100.0`；机构持仓从 `0.97.0` 升级是安全的，两版导出面完全一致，仅底层 `@d-matrix/icons-svg` 从 `0.44.0` 升到 `0.47.0`。
- `dm-create-mfe` 模板仍固定 `0.7.2`，新生成项目不会自动获得新基线，需另行升级。
