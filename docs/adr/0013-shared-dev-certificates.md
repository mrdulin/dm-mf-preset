---
status: accepted
---

# 本地开发证书由 preset 在项目外一次性生成并分发

宿主与每个子应用此前各自执行 `mf gen:cert`，同一域名生成三份不同的自签证书；浏览器按 `host:port` 保存「继续访问」例外，未放行的端口在跨源 manifest fetch 时抛 `TypeError: Failed to fetch`，被 MF 报成 `RUNTIME-003`。现在由 preset 从应用仓库外的共享 `.env` 读取 `LOCAL_DEV_HOSTS`，生成一份证书集到外部目录，再用 `sync:cert --to` 显式分发到各应用；`doctor --to` 校验各仓库证书是否与共享目录一致。本文 supersede ADR 0012 的「每个应用仓库各自生成」部分，并修订 ADR 0011 中「证书文件名由应用根 `.env` 推导」的表述。

## Why

证书相同才可能只导入一次浏览器信任；各仓库独立生成保证了每次都不同，正是 3002 端口失败而 3004 成功的原因。仓库清单不写进共享配置，是因为那是第二处拓扑真相源：新增仓库应改命令与文档，而不是改一份看似配置、实则必须和目录结构同步的 JSON。preset 也不自动改系统信任存储——跨平台信任操作差异大且不可逆，文档给出 Windows 命令即可。

## Considered Options

- **各仓库继续 `gen:cert`**：拒绝，同一域名仍有多份证书，浏览器例外无法复用。
- **共享配置里加 `MF_CERT_REPOS` 清单**：拒绝，仓库清单与目录结构会漂移；改为 `sync:cert` / `doctor` 的 `--to` 显式参数。
- **新增 `trust:cert` 命令自动导入系统信任**：拒绝，信任存储跨平台差异大且属于用户机器状态；只写文档，不自动执行。
- **新开 `gen:shared-cert` 命令**：拒绝，与 `gen:cert` 形成两套生成语义；扩展现有命令并保留默认值即可。

## Consequences

- `gen:cert` 新增 `--env-file` / `--out`，默认仍读 `<root>/.env`、写 `<root>/certs`，旧调用不破。
- `sync:cert` 复制前比对 `.crt`/`.key` 指纹，相同跳过、不同报错；`doctor` 的 `CERT-SHARED-DRIFT` 在缺文件、多域名、内容不一致时报 error。
- 各应用仓库删除 `gen:cert` script，证书目录仍保持 gitignore；浏览器信任需人工导入共享证书并重启浏览器。后续 `dm-create-mfe` 模板重新为新项目提供 `gen:cert`（调用 `mf gen:cert --if-empty`，只允许空目录首次生成），但仍以复制/同步共享证书为主流程。
- 共享 `.env` 只描述域名，不描述仓库拓扑；`--to` 的仓库列表由调用方给出。
