---
status: accepted
---

# 本地开发域名唯一来源是 .env 的 LOCAL_DEV_HOSTS

应用侧不再声明 `DEV_HOSTS`；preset 工厂的 `devHosts` 入参与 `SubAppIdentity.devHosts` 类型字段删除。`LOCAL_DEV_HOSTS` 从「个人覆盖值」升格为本地域名的唯一来源：非生产启动时从应用根 `.env` 读取该 JSON（按 `CONFIG_ENV` 取 host），缺失该键或当前环境无对应值时直接报错，不再回落到内置默认值。宿主 `hostSelfRemote.cjs` 同构改动。各仓库 `.env.example` 与存量 `.env` 预填全部四个环境的默认值；`hasPersonalHost` 概念随之退休，所有环境的 host remote 统一走绝对地址。

## Why

域名此前有两处真相源——应用侧 `DEV_HOSTS`（团队默认）与 `.env` 的 `LOCAL_DEV_HOSTS`（个人覆盖），preset 与宿主各实现一遍同样的解析逻辑；新子应用若 `.env` 缺配置仍靠前者的内置域名启动，导致「证书要按哪个域名生成」无法从单一位置回答。`gen:cert` 要按域名生成证书，必须先有一个唯一且显式的来源。去掉 `DEV_HOSTS` 并把 `LOCAL_DEV_HOSTS` 设为唯一来源后，证书、remote URL、dev server host 全部从同一个 JSON 推导，双轨回落消失。

## Considered Options

- **保留 `DEV_HOSTS` 作为回落默认值（preset 内置兜底）**：拒绝，两处真相源继续存在，`gen:cert` 就得同时读代码常量与 `.env`，且「未配置也能启动」会让缺证书问题更隐蔽。
- **只改子应用、不动 preset 契约**：拒绝，`devHosts` 是 preset 必填参数，应用不传就无法启动；要么在应用内换个地方保留常量（没真正移除），要么破坏契约。
- **把默认值写进 `.env.example` 但不写真实 `.env`**：拒绝，preset 不读 `.env.example`，存量仓库升级后会直接起不来；选择预填真实 `.env` 并要求存量手工迁移。

## Consequences

- `SubAppIdentity` 只剩 `uniqueName`、`mfName`、`buildMode` 三项；`resolveLocalDevHost` 签名改为 `(configEnv, hosts)`，`hasPersonalHost` 与 `resolveHostRemote` 的条件分支删除，qa/uat/prod 的 remote URL 改为绝对地址。
- 未配 `.env` 或 `LOCAL_DEV_HOSTS` 的仓库在非生产启动时会明确报错，不再静默使用团队默认域名；这是有意的 breaking change，需在升级说明中要求手工补 `.env`。
- 生产构建（`NODE_ENV=production`）仍不读 `.env`、不解析该变量，发布行为不变。
- ADR 0006 中「三个身份参数」的表述被本 ADR 取代；`rspack.base` 退出子应用路径等其余结论仍有效。

## 修订（2026-12-14）

`LOCAL_DEV_HOSTS` 仍是 dev serve host 与 remote URL 的唯一来源；证书文件名的域名改由仓库外共享 `.env` 的同名键推导，见 ADR 0013。
