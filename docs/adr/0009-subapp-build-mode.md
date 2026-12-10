---
status: accepted
---

# 子应用构建模式由 preset 单一入口选择

ADR-0006 与 ADR-0008 把子应用配置收敛为工厂生成、应用侧只传白名单参数。机构持仓子应用随后需要把「独立页面产物」与「宿主内嵌产物」拆成两条交付链路：独立页面保留全局 CSS 与 HTML，remote 不生成 HTML 且不能携带宿主已提供的全局样式。决定给 `createSubAppRspackConfig` 增加必需的 `buildMode` 参数，只接受 `standalone` / `remote`，未传即报错；npm script 设置 `MF_BUILD_MODE`，应用配置显式读取后传参，工厂不再直接读取环境变量，并按模式选择 entry、expose、插件与 CSS 忽略规则。

## Considered Options

- **应用侧写多份 rspack 配置或二次改工厂返回值**：拒绝，违反 ADR-0006/0008 的配置边界，且会把 entry/output/plugins 等不变量泄漏到应用。
- **同一配置多 entry，按 entry 配置 splitChunks**：拒绝，Rspack 的 `splitChunks` 是配置级规则，不能按 entry 区分。
- **环境变量作为 script 开关 + preset 单一入口 + 应用显式传参**：接受。命令名不变，npm script 显式设置模式；preset 不读全局环境，只校验应用传入的白名单参数并生成完整配置。

## Consequences

- `BUILD_MODES` 与 `shouldIgnoreRemoteGlobalCss` 从 preset 导出，测试与插件共用同一规则，不穿透插件私有字段。
- remote 模式通过 `IgnorePlugin` 忽略 dmui-v4、antd v3 与 Tailwind 全局样式；不忽略 antdV4，因为没有全局 CSS import 且 SWC 自动转换只匹配 `antd`。
- 应用侧仍不接触 entry/output/plugins；模式作为白名单参数由应用配置从 `MF_BUILD_MODE` 读取后显式传入，未传时构建失败，避免静默产出错误产物。
- 详细交付链路与应用侧后果见 `dm-mfe-institution-position/docs/adr/0016-split-standalone-and-remote-builds.md`。

## 验证

- `pnpm test` 覆盖模式校验、两种模式的 entry/expose/HTML/插件形状、完整 CSS 忽略清单，以及真实 CLI remote 产物不包含全局 CSS。
