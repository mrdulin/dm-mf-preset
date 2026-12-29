# CLI 工具

免安装可直接用 `npx @d-matrix/mf-preset <命令>`；已把 `@d-matrix/mf-preset` 装进仓库 `devDependencies` 时，`npx mf <命令>` 与全名调用都解析到本地安装的版本，两种写法等价。未安装时不要写 `npx mf`——会命中 npm 上无关的 `mf@0.1.8` 包。需要固定版本时可写 `npx @d-matrix/mf-preset@<版本> <命令>`。

若需在本仓库运行 `doctor`，且该仓库未安装 `@rspack/core`，工具自身的 `@rspack/core` 仍是 peer，需另行安装。各命令的加载路径不引入 `@rspack/core`、`@module-federation/enhanced`、`postcss` 等构建依赖；首次 `npx` 仍会下载整包 `dependencies`（实测约 180 MB 临时目录），属于 npm 安装时刻的包体成本，与运行期加载无关。见 `adr/0017-cli-path-without-build-dependencies.md`。

## `gen:cert`

```bash
npx @d-matrix/mf-preset gen:cert [projectRoot] [--env-file <path>] [--out <dir>] [--if-empty]
```

一次性生成**共享开发证书**：从 `--env-file` 指向的仓库外 `.env` 读取 `LOCAL_DEV_HOSTS` 全部域名，写到 `--out` 目录的 `<host>.key` / `<host>.crt`（RSA 2048、有效期 365 天、SAN 含该域名）。省略这两个选项时保持旧行为（读 `<projectRoot>/.env`、写 `<projectRoot>/certs`），`projectRoot` 默认为 `process.cwd()`。缺少 `LOCAL_DEV_HOSTS` 时明确报错，不读 `.env.example`、不内置域名兜底。默认无条件覆盖同名证书；传 `--if-empty` 时目标目录已有任何 `.crt`/`.key` 就报错退出且不覆盖，只允许空目录首次生成——脚手架模板的 `pnpm gen:cert` 即用此形态，后续用复制 `certs/` 目录复用同一套证书。

```bash
npx @d-matrix/mf-preset gen:cert --env-file ../dev-certs.env --out ../mf-dev-certs
```

## `sync:cert`

```bash
npx @d-matrix/mf-preset sync:cert --env-file <path> --from <dir> --to <repo>...
```

把共享证书分发到各应用仓库的 `certs/`。`--to` 写应用仓库根路径，可重复；仓库清单不写入配置文件。目标缺少证书时复制，内容一致时跳过，内容不同时报错且不覆盖（需人工先移走旧证书）。退出码 1 表示至少一个目标冲突。

```bash
npx @d-matrix/mf-preset sync:cert --env-file ../dev-certs.env --from ../mf-dev-certs \
  --to ../dm-web-react/apps/main --to ../dm-mfe-institution-position --to ../dm-mfe-pingan-lishun-management
```

共享证书需**人工导入浏览器信任存储**才能让所有端口复用同一次信任；Windows 可用 `certutil -user -addstore Root <shared-dir>/<host>.crt`，之后重启浏览器。preset 不自动修改系统信任状态。应用仓库的 `certs/` 仍应保持在 gitignore 中。

## `doctor`

```bash
npx @d-matrix/mf-preset doctor [projectRoot] [--env-file <path> --from <dir> [--to <repo>...]]
```

对 `rspack.config.js` / `.ts` 与 `package.json` 做静态文本检查：插件选型、`asyncStartup`、`exposes` 的键与路径、`shared`/`externals` 冲突、proxy 头。Rspack 会自动改写 import，裸 `antd` shared 键会被报告，前缀键 `antd/es/` 可接受；`createMFRspackConfig` 与 `sharedDependencies` 变量均被识别为合法配置形态。

传 `--env-file` 与 `--from` 时额外检查共享证书一致性：`--to` 列出的每个仓库都不得缺失、多出或篡改 `<host>.crt`/`<host>.key`，否则报 `CERT-SHARED-DRIFT`；省略 `--to` 时只检查当前仓库的 `certs/`。发现错误时退出码为 1。
