---
status: accepted
---

# 子应用宿主 remote 按宿主部署槽在运行时解析

`createSubAppRspackConfig` 的生产构建不再写死宿主 remote 为 `dmWebFederation@/quote-web/mf-manifest.json`。预设注入 MF runtime plugin，在注册 remote 前读取宿主页面提供的当前部署槽，把 `dmWebFederation` 的 entry 解析为 `/<部署槽>/mf-manifest.json`；无有效槽信息时保留构建期入口作为回退（prod 默认槽仍为 `/quote-web/mf-manifest.json`，dev 仍为 `LOCAL_DEV_HOSTS` 推导的本地 host 地址）。

## Why

部署槽（`quote-web` / `quote-web-rc` / `quote-web-preview`）是发布期概念，不是构建期信息：`CONFIG_ENV` / `API_ENV` 是后端环境且生产构建不读取，`MF_BUILD_MODE` 只分 standalone / remote；外部发布流水线对子应用发布步骤不可增改参数，也不允许新增环境变量。此前子应用在 RC 页面仍按写死的 `/quote-web/mf-manifest.json` 请求宿主，落在 prod 槽。

宿主自身已经具备槽信息：宿主 `index.html` 写入 `SUBPATH = "SUBPATH_OVERRIDE"`，由宿主 postbuild 以发布参数 `previewFolderName` 替换为实际槽名（prod `quote-web`、RC `quote-web-rc`、preview `quote-web-preview`），宿主 `publicPath.ts` 与 `flexibleScreenUrl.ts` 均依赖该全局值。子应用与宿主运行在同一页面，读取同一来源即可让同一份构建产物服务所有部署槽，无需为 RC 准备第二份产物。

## Considered Options

- **新增环境变量或构建参数按槽改写 remote**：拒绝。不允许新增环境变量，发布流水线也不能为子应用传新参数；即使可行，也会让同一份代码产生按槽差异的构建输入。
- **发布期占位符替换（仿宿主把 `/quote-web` 替换为槽名）**：拒绝。需要外部流水线在子应用 postbuild 传槽名；子应用 postbuild 现有的 `previewFolderName` 表示子应用自己的 publicPath 目录，不能挪用来表示宿主部署槽。
- **为 RC 单独构建/部署一份产物**：拒绝。没有槽信息输入通道时，RC 与 prod 用相同输入构建，产物仍写死同一路径；即便有通道也会产生双产物、双份验证，每加一个预览槽还要再加一套。
- **RC 网关重写 `/quote-web/*` → `/quote-web-rc/*`**：拒绝。同域时无法区分来自 RC 页面还是 prod 页面的请求；非 prod 宿主 manifest 的 `publicPath` 为 `"auto"`，会按 manifest 请求目录推导资源基址，后续入口与 chunk 仍落回 `/quote-web/`；硬编码继续留在产物里，每加一个槽都要加规则。
- **运行时按宿主部署槽解析（采纳）**：预设向 MF 配置注入 runtime plugin，在 `beforeRegisterRemote` 钩子里仅当页面存在合法的部署槽时改写 `dmWebFederation` 的 entry；合法槽指非空、不是未替换的占位符 `SUBPATH_OVERRIDE`、且只包含路径段安全字符。其他 remote 与无法取得槽信息的场景保持原入口。

## Consequences

- `window.SUBPATH` 成为宿主 ↔ 子应用的跨仓契约；宿主必须继续由 postbuild 注入实际槽名。宿主本地 dev 模板未注入 `SUBPATH`，生产模板未经过 postbuild 时其值仍是占位符字面量 `SUBPATH_OVERRIDE`，子应用都会忽略并保持构建期入口（dev 为本地开发地址）。
- 需要 preset 发版、各子应用升级并重建后，RC / preview 槽才指向同槽宿主 manifest；未升级的子应用仍写死 `/quote-web/mf-manifest.json`，只影响非 prod 槽。
- 修订宿主 ADR 0068 中「manifest 地址固定为 `/quote-web/mf-manifest.json`」的线协议表述：prod 默认槽仍为该路径，其他槽在运行时解析为 `/<部署槽>/mf-manifest.json`；容器名与入口文件名模板不变。
- 不新增部署占位符，子应用 `postbuild.js` 的占位符集合保持 `VERSION_OVERRIDE` / `CONFIG_ENV_OVERRIDE` / `PUBLIC_PATH_OVERRIDE`。
- 需同步更新 preset 的 fixture 与配置测试断言，以及宿主 `.codebuddy/skills/dm-mfe-migration` 的 `release-order.md`、`anti-patterns.md` 与 `verify_skill_docs.py` 核对基准。

## 验证

2026-12-28 实测命令与结果：

- `npm test`（`dm-mf-preset`）：退出码 0；6 个测试脚本全部通过，其中 `test/host-remote-deploy-slot.test.js` 覆盖合法槽改写、占位符/非法槽回退、非目标 remote 不改写与真实 MF runtime 生命周期，`test/subapp-config.test.js` 的真实 fixture 构建通过并断言产物包含部署槽 runtime plugin。
- `python .codebuddy/skills/dm-mfe-migration/scripts/verify_skill_docs.py .`（`dm-web-react`）：退出码 0。
