---
status: accepted
---

# `gen:cert --if-empty` 只允许空目录首次生成证书

`gen:cert` 默认无条件覆盖同名 `<host>.key`/`<host>.crt`（共享证书目录 `npx mf gen:cert --env-file ... --out ...` 与缺证书重生成依赖该行为）。为脚手架模板的 `pnpm gen:cert` 新增 `--if-empty` 选项：目标 `certs/` 目录已有任何 `.crt` 或 `.key` 文件时以非零退出码报错且不写任何文件；只有目录不存在或只有非证书文件时才调用 openssl 生成。模板 `package.json` 写 `"gen:cert": "mf gen:cert --if-empty"`。首次生成后，其他新项目与新仓库都通过复制已生成的 `certs/` 目录复用同一套证书，而不是再生成一套。

## Why

新项目仍须能复用宿主/存量应用的共享证书，否则浏览器按 `host:port` 记录的信任例外要逐端口重新放行，跨源 manifest fetch 会报 `RUNTIME-003`。但新项目又是零证书起步，需要一条在项目内可执行的首次生成路径：直接调用旧 `gen:cert` 会在第二次执行时静默覆盖 `certs/`，产生与共享目录内容不同的证书，且没有提示。把「已有证书拒绝覆盖」放在 preset 的 CLI 选项里，而不是模板脚本里自写 openssl，可以复用 `LOCAL_DEV_HOSTS` 解析、SAN/有效期/密钥参数与 Windows 的 `MSYS_NO_PATHCONV` 处理，保持全仓证书生成参数一致。

## Considered Options

- **模板脚本自己写 openssl / 或在 npm script 里判断 `certs/` 是否为空**：拒绝，重复实现 `.env` 解析与 openssl 调用参数，且与 preset 的 `gen:cert` 两份逻辑会漂移。
- **让 `gen:cert` 默认就拒绝覆盖**：拒绝，会破坏共享目录重新生成与存量仓库的旧调用；改为显式 `--if-empty` 选项，默认行为保持不变。
- **在模板 npm script 上用 `pregen:cert` 钩子检查目录**：拒绝，钩子脚本需额外文件且绕过了 preset 报错格式，CLI 选项一处即可覆盖。

## Consequences

- `generateDevCerts` 选项新增 `ifEmpty`；`mf gen:cert --if-empty` 由 CLI 解析，缺值选项解析逻辑不把 `--if-empty` 当带值 flag。
- 模板 `package.json` 新增 `"gen:cert": "mf gen:cert --if-empty"`，配合 `@d-matrix/mf-preset` 新版本（模板依赖基线同步升级）生效。
- 报错文案指向「已有证书时复用：复制已生成证书目录的 `certs/`」，不自动删除也不覆盖。
- 各应用仓库原有的共享证书流程不变：共享目录 `npx mf gen:cert --env-file ... --out ...` 不带 `--if-empty` 仍可重新生成，`sync:cert` 分发也不变。
