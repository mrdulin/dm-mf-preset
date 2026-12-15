---
status: superseded by ADR-0006 (子应用路径)
---

# 通用构建配置以「骨架 + 参数化差异」下沉，宿主不消费

宿主 dm-web-react 与子应用共享大量 rspack 配置，但差异项（chrome target、React runtime、入口与输出路径）与宿主定制项（多入口、SharedWorker、Copy、devServer proxy）不能一刀切对齐。我们决定 preset 只抽与业务无关的静态构建骨架（loader 链骨架、optimization、通用插件与 devServer 通用项），`optimization` 作为可关闭的默认基线；随应用变化的规则（如带 CSS Module 前缀的 scss 规则）由应用在自己的 `rspack.config.js` 中提供，宿主保持现状、不消费 preset 配置。这样子应用能复用宿主的构建优化，又不把宿主的值强加给现有子应用。

## Considered Options

- **严格交集**：只抽两边当前都存在的配置；拒绝，因为用户明确要求复用宿主独有的 `optimization`。
- **宿主基线 + 对齐**：子应用统一采用宿主值；拒绝，因为会把 chrome 49 和 `automatic` runtime 强加给现有子应用，属于行为变更。

## Consequences

基础配置还纳入 `devtool`（dev 为 `eval-source-map`）、`cache`、`experiments.cache`、`stats`、`ignoreWarnings`。这会改变子应用 dev 环境默认的 sourcemap 行为，此变更已被接受。

静态 CSS 链与 CSS 压缩的兼容目标都由基础配置给出默认值 `chrome >= 48`（子应用基线，宿主的 49 会改变现网产出）。当时的目标值写在 `rules` / `minimizer` 数组里，`extends` 无法只改数组中的某个值，因此当时的覆盖入口是一个环境变量：应用在自己的 `rspack.config.js` 顶部改写 `process.env.MF_CSS_TARGETS`（CLI 先执行应用配置、再加载被继承的基础配置）。此前的「minimizer 目标固定、不提供覆盖入口」曾被这个统一开关取代；该覆盖入口已于 2026-12-15 移除，见下方修订。

宿主独有的增强/诊断插件（`ReactRefreshPlugin`、`RetryChunkLoadPlugin`、`RsdoctorRspackPlugin`、`TsCheckerRspackPlugin`、`codeInspectorPlugin`）一律不进基础配置。尤其 `ReactRefreshPlugin` 与 swc 的 `react.refresh`/`runtime` 成对生效，单独下沉只会得到无效配置。

## 修订（2026-12-15）

上文的环境变量覆盖入口已移除：`.css` 链、scss 链与 CSS 压缩器共用 `rspack-base-config.js` 导出的 `CSS_TARGETS = 'chrome >= 48'` 单一常量，不再提供 `MF_CSS_TARGETS` 覆盖。五个仓库均无调用方设置该变量，移除不改变现有产物；保留该入口会让两条链各自读进程环境，且基础配置的读取早于 `dotenvx.config`，存在目标漂移风险。上文表述仅作历史记录。
