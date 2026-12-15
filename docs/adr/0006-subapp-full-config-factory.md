---
status: superseded by ADR-0011
---

# 子应用完整配置由 preset 工厂生成，extends 骨架退出子应用路径

> 本 ADR 的「三个应用身份参数」已由 [ADR-0011](./0011-local-hosts-as-single-source.md) 修订：`DEV_HOSTS` 从应用侧移除，域名唯一来源是 `.env` 的 `LOCAL_DEV_HOSTS`。其余结论不变。

子应用的 rspack 配置文件退化为三个应用身份参数（`DEV_HOSTS`、`uniqueName`、`mfName`）的工厂调用：构建配置（swc/scss/CSS/asset/optimization/插件/Html/devServer）、MF 容器与 remote、宿主类型下载、本地证书与发布期占位符脚本全部由 preset 生成。发布脚本源码随 preset 发布，构建时复制到产物目录，外部发布流水线在产物目录调用它的命令保持不变。旧 `rspack.base` 静态骨架与 ADR 0002/0004 在子应用路径上被取代；宿主仍不消费 preset 配置。

## Why

`extends` 只能传配置路径，无法把 MF 容器名、host remote 与 CSS Module 前缀喂给基础配置；应用侧一旦只剩三个参数，就必须由工厂而不是静态对象来生成其余配置。产物占位符的替换脚本若留在应用侧，preset 与应用之间会形成无测试覆盖的字面量契约，脚本移入 preset 并把 `CONFIG_ENVS` 收敛为一份后，这条契约可在包内测试锁定。子应用应用根从 `process.cwd()` 推导：CLI 从应用根启动，preset 的 fixture 测试也以夹具根为 cwd，不需要第四个参数。

## Considered Options

- **继续扩展 `extends` 骨架，身份值从环境变量或 package.json 隐式读取**：拒绝，合并语义无法覆盖 MF 插件参数与环境推导，且隐式来源无法在配置层验证。
- **新增并列工厂并继续使用 `extends`**：拒绝，`extends` 的数组替换语义要求应用写 `'...'` 哨兵，与「应用侧只有三个参数」冲突。
- **发布脚本新增 `mf postbuild` 子命令，流水线改为从应用根调用**：拒绝，发布流水线在仓库外，改动不可见契约的风险高于收益；保留产物目录内自包含脚本。

## Consequences

- `rspack.base.js` 删除；`@d-matrix/mf-preset/rspack.base` 不再是可用入口。锁 0.3.x 的宿主与 fund-position 不受影响，模板与新工厂同步改写。
- `uniqueName` 与 `mfName` 是两个独立参数，当前取值相等但用途不同：前者是 rspack 产物唯一名，后者是 MF 容器名与 CSS Module 类名前缀。
- 工厂仅在 `NODE_ENV != production` 读取应用根 `.env`；当时在 `serve` 时由工厂设置 `NODE_TLS_REJECT_UNAUTHORIZED=0` 并从宿主拉取类型（自 2026-12-15 起改由调用方脚本设置，见下方修订），构建与 CI 不读证书、不拉类型。
- 发布期占位符 `VERSION_OVERRIDE` / `CONFIG_ENV_OVERRIDE` / `PUBLIC_PATH_OVERRIDE` 只在生产构建写入产物，`previewFolderName` 默认取应用根 `package.json` 的 `name`；复制脚本时把 `CONFIG_ENVS` 与默认值烘焙进脚本，脚本本身仍是发布流水线可直接执行的普通 JS。
- 旧工单 `.scratch/shared-rspack-preset/spec.md` 标记为 superseded；解析函数测试迁到 preset，应用侧只保留身份参数与工厂调用形态的薄测试。

## 修订（2026-12-15）

`NODE_TLS_REJECT_UNAUTHORIZED=0` 不再由工厂在 `serve` 时写入进程环境，改由子应用的 `dev` / `dev:remote` 脚本显式设置，脚手架模板同步；工厂仍按原契约在 `serve` 拉取宿主类型，`NODE_ENV != production` 读取应用根 `.env` 的行为不变。原因是该写入是进程级且不可逆，会连带放行同进程内无关 HTTPS 请求；MF 类型下载插件没有可传入 agent / CA 的配置面，无法在工厂内收窄作用域。
