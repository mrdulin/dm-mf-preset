---
status: superseded by ADR-0013
---

# 通过 preset 的 mf gen:cert 一次性生成本地开发证书

本地 HTTPS 证书由 preset 提供 `mf gen:cert` 子命令一次性生成：读取应用根 `.env` 的 `LOCAL_DEV_HOSTS` 全部 value，为每个 host 调用 openssl 生成 `certs/<host>.key` 与 `certs/<host>.crt`（`-days 365`，SAN 含该 host）。命令不挂 `predev` hook、不内置域名兜底：`.env` 缺该键时明确报错。四类仓库（宿主 `apps/main`、两个子应用、脚手架生成的新项目）各挂一条 `gen:cert` npm script 调用它。

## Why

此前证书靠各仓库 README 里的 openssl 命令手工生成，脚手架生成的新项目完全没有证书提示，导致 `pnpm dev:remote` 因 `readDevCert` 抛错直接启动失败。证书必须按域名生成，域名来源在 ADR-0011 已收口到唯一的 `LOCAL_DEV_HOSTS`；把生成逻辑放进 preset 的 `mf` bin，是「写一次、四类仓库都能调」的唯一共享位置。一次性手动命令而非自动 hook，是为了避免在 `rspack serve` 前隐式写文件、也避免把 openssl 失败和启动失败混在一起。

## Considered Options

- **放脚手架模板、其他仓库手工复制脚本**：拒绝，四份拷贝会漂移，且覆盖不到宿主与存量子应用。
- **新增独立小包 `@d-matrix/dev-cert`**：拒绝，多一个包要维护，收益不足以抵消发布成本。
- **挂 `predev:remote` 自动生成**：用户明确拒绝；且会在每次启动时覆盖证书、掩盖 openssl 缺失等错误。

## Consequences

- preset `files` 已包含 `src/`，新子命令随包发布；四类仓库需升级到含该命令的 preset 版本并各自加 `gen:cert` script。
- 依赖机器上有 openssl（Git for Windows 自带；README 命令已验证）；纯 JS 方案（selfsigned / node-forge）未采用，跨平台收益不足以引入新依赖。
- 生成的是自签证书，浏览器仍需手工信任；`certs/` 沿用各仓库 gitignore，私钥不入库。
- 该命令只读 `.env`、不读 `.env.example`，与 ADR-0011 的唯一来源保持一致。
