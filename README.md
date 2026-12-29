# @d-matrix/mf-preset

通用的 Rspack Module Federation 配置预设、诊断工具与脚手架。

## 安装

```bash
npm install -D @d-matrix/mf-preset @rspack/core
```

`@module-federation/enhanced` 是本预设的依赖，使用工厂时无需单独安装；绕过工厂自行构造 `ModuleFederationPlugin` 的配置仍需自己装一份，否则 `npx @d-matrix/mf-preset doctor` 会报 `CONFIG-PLUGIN`。

## 快速开始（子应用）

子应用只需声明身份参数，其余构建、MF、本地开发与发布期配置由**子应用完整配置工厂**（`createSubAppRspackConfig`：接收少量身份参数、生成子应用所需完整构建配置的生成器）生成：

```js
const { createSubAppRspackConfig } = require('@d-matrix/mf-preset');

module.exports = createSubAppRspackConfig({
  uniqueName: 'mfeExample',
  mfName: 'mfeExample',
  buildMode: process.env.MF_BUILD_MODE,
});
```

**应用身份参数**（必须由子应用自己声明的取值）是 rspack 唯一名 `uniqueName` 与联邦容器名 `mfName`。本地开发域名不属于身份参数，它来自**本地域名唯一来源**：应用根 `.env` 中的 `LOCAL_DEV_HOSTS`（JSON，按 `CONFIG_ENV` 取 host），决定 dev serve host 与 remote URL。

```dotenv
CONFIG_ENV=dev
LOCAL_DEV_HOSTS='{"dev":"local.dev.example.com","qa":"local.qa.example.com","uat":"local.uat.example.com","prod":"local.example.com"}'
```

该来源是 dev serve 的 host 与 remote URL 的推导起点；当前 `CONFIG_ENV` 缺少对应键时直接报错，没有内置兜底。证书来自仓库外的**共享开发证书**，不从这里推导。

首次开发前在应用仓库外生成一份共享证书并分发到各应用（见下方 `gen:cert` / `sync:cert`）；各应用仓库不再各自执行 `gen:cert`。

## 宿主用法

宿主不走子应用完整配置工厂，仍可使用底层 `createMFRspackConfig`：

```js
const { createMFRspackConfig } = require('@d-matrix/mf-preset');

module.exports = createMFRspackConfig({
  name: 'mfeExample',
  exposes: { './export-app': './src/export-app.tsx' },
  remotes: { provider: 'provider@https://cdn.example.com/mf-manifest.json' },
  port: 3002,
});
```

底层工厂强制 `experiments.asyncStartup`、`manifest`、`shareStrategy: 'loaded-first'`、`shared` 基线、dev server 的 CORS 响应头与默认端口 3002，并透传 `runtimePlugins`（MF runtime plugin 路径或 `[path, options]` 元组数组）用于注入运行时能力；子应用完整配置工厂会自动注入部署槽解析插件。多入口、SharedWorker、诊断/增强插件等**宿主定制配置**（只服务于宿主、不属于本预设的配置）仍由宿主自行持有。

## 配置说明

子应用完整配置工厂从 `process.cwd()` 推导应用根，生成子应用所需的一切：`context`、`entry`（`./src/standalone.tsx`）、`output`（`main/dist`、内容哈希文件名、`uniqueName`）、swc/scss/CSS/asset 规则、`@` → `src` 别名、`optimization`、DefinePlugin（`NODE_ENV` / `API_ENV` / `CONFIG_ENV`）、`CssExtractRspackPlugin`（CSS 产物同样按 `[name].[contenthash:8].css` 命名，避免 CDN 长期缓存旧 `styles.css`）、`ProgressPlugin`、MF 插件（`remoteEntry` 文件名带 `[contenthash:8]`，宿主经 `mf-manifest.json` 解析消费方入口）、`HtmlRspackPlugin`（`./src/index.html`）、dev server 的 host/端口/HTTPS，以及 `postbuild.js` 的拷贝。

`uniqueName` 与 `mfName` 相互独立：前者是 rspack 产物标识，后者命名 MF 容器并作为 CSS Module 类名前缀。

- **本地域名**：`LOCAL_DEV_HOSTS` 只在非生产构建读取，且只认应用根 `.env`（与 `gen:cert` / `sync:cert` / `doctor` 一致，不受 shell 同名变量影响）；`LOCAL_HOST_PORT` 与 `LOCAL_MFE_PORT` 覆盖默认 8000 / 3002 端口。`serve` 时会从解析出的宿主读取 `@mf-types.zip` 类型；本地自签证书的 TLS 放行由调用方 `dev` / `dev:remote` 脚本的 `NODE_TLS_REJECT_UNAUTHORIZED=0` 提供，工厂不改写进程环境；生产与 CI 构建不做这两件事。
- **子应用本地联调代理**（子应用独立启动时连接本地后端服务的 dev server 代理规则，区别于宿主集成场景的本地 proxy）：通过 `devServerProxy` 传入，数组形状与 Rspack `devServer.proxy` 原生一致（每项含 `context`、`target`、`pathRewrite`、`changeOrigin`、`secure` 等）。配置按原样整体写入，不合并、不逐项校验；只在 `serve` 生效，不进入生产/CI 构建。宿主集成的 proxy 留在宿主配置里。
- **共享依赖**：基线包含 `react`、`react-dom`、`react-redux`、`lodash`、`moment`、裸 `echarts` 与 `echarts/`、`echarts-for-react`、`antd/es/` 与 `antdV4/`、`@dm/dmui-v4`、`@d-matrix/icons-react`、`styled-components`、`react-dnd` 与 `react-dnd-html5-backend`，全部 `singleton: true`。`DEFAULT_SHARED_VERSIONS` 导出的值本身就是 `^` 开头的 semver 范围字面量；`shared` 按包深合并，`sharedVersions` 覆盖时原样使用调用方给的值（不再自动补 `^`），需写范围请显式写 `^`。MF shared 只适用于 npm 包；宿主本地源码模块（store/history 等实例身份模块）不得 shared 化，见宿主 `docs/adr/README.md`（0060/0062）。
- **类型声明**：子应用只暴露 `./export-app`，不生成自身类型（`generateTypes: false`）；宿主不消费子应用类型。`serve` 时仍从宿主拉取 `@mf-types.zip`，供本地类型检查使用；CI/部署构建不拉取。底层 `createMFRspackConfig` 的 `dts` 默认 `false`，需要生成类型的调用方显式传 `true` 或配置对象。
- **CSS**：目标固定为 `chrome >= 48`，`.css` 链、scss 链与 CSS 压缩器共用同一常量，不提供环境变量覆盖入口。`@rspack/core` 保持 peer（>= 1.7.4）；loader、sass、dotenvx 与 MF 插件由预设提供，应用无需重复安装。
- **部署占位符**（生产构建写入产物、发布阶段由预设脚本统一替换的约定字面量）：`VERSION_OVERRIDE`、`CONFIG_ENV_OVERRIDE`、`PUBLIC_PATH_OVERRIDE`。生产构建不读取 `CONFIG_ENV`；子应用宿主 remote 在运行时按宿主页面注入的部署槽解析为 `/<部署槽>/mf-manifest.json`（宿主为 MF 运行时提供 `window.SUBPATH`），无有效槽信息（本地 dev 或占位符未替换）时保留构建期入口：prod 默认 `dmWebFederation@/quote-web/mf-manifest.json`，dev 为 `LOCAL_DEV_HOSTS` 推导的本地 host 地址。manifest 不缓存，内部记录带 contenthash 的真实入口文件名。构建时预设把带环境白名单与应用 `package.json` 名称的 `postbuild.js` 拷到产物目录（`serve` 产物在内存，不拷贝），发布阶段可在该目录执行 `node postbuild.js version=<v> env=<env>`。开发构建写真实值，不进入替换流程。
- **不在预设内**：`ReactRefreshPlugin`、`RetryChunkLoadPlugin`、`RsdoctorRspackPlugin`、`TsCheckerRspackPlugin`、code-inspector 等诊断/增强插件，以及多入口与 SharedWorker，均属于宿主定制配置。

## CLI 工具

免安装可直接用 `npx @d-matrix/mf-preset <命令>`；已把 `@d-matrix/mf-preset` 装进仓库 `devDependencies` 时，`npx mf <命令>` 与全名调用都解析到本地安装的版本，两种写法等价。未安装时不要写 `npx mf`——会命中 npm 上无关的 `mf@0.1.8` 包。需要固定版本时可写 `npx @d-matrix/mf-preset@<版本> <命令>`。

若需在本仓库运行 `doctor`，且该仓库未安装 `@rspack/core`，工具自身的 `@rspack/core` 仍是 peer，需另行安装。各命令的加载路径不引入 `@rspack/core`、`@module-federation/enhanced`、`postcss` 等构建依赖；首次 `npx` 仍会下载整包 `dependencies`（实测约 180 MB 临时目录），属于 npm 安装时刻的包体成本，与运行期加载无关。见 `docs/adr/0017-cli-path-without-build-dependencies.md`。

### `gen:cert`

```bash
npx @d-matrix/mf-preset gen:cert [projectRoot] [--env-file <path>] [--out <dir>]
```

一次性生成**共享开发证书**：从 `--env-file` 指向的仓库外 `.env` 读取 `LOCAL_DEV_HOSTS` 全部域名，写到 `--out` 目录的 `<host>.key` / `<host>.crt`（RSA 2048、有效期 365 天、SAN 含该域名）。省略这两个选项时保持旧行为（读 `<projectRoot>/.env`、写 `<projectRoot>/certs`），`projectRoot` 默认为 `process.cwd()`。缺少 `LOCAL_DEV_HOSTS` 时明确报错，不读 `.env.example`、不内置域名兜底。

```bash
npx @d-matrix/mf-preset gen:cert --env-file ../dev-certs.env --out ../mf-dev-certs
```

### `sync:cert`

```bash
npx @d-matrix/mf-preset sync:cert --env-file <path> --from <dir> --to <repo>...
```

把共享证书分发到各应用仓库的 `certs/`。`--to` 写应用仓库根路径，可重复；仓库清单不写入配置文件。目标缺少证书时复制，内容一致时跳过，内容不同时报错且不覆盖（需人工先移走旧证书）。退出码 1 表示至少一个目标冲突。

```bash
npx @d-matrix/mf-preset sync:cert --env-file ../dev-certs.env --from ../mf-dev-certs \
  --to ../dm-web-react/apps/main --to ../dm-mfe-institution-position --to ../dm-mfe-pingan-lishun-management
```

共享证书需**人工导入浏览器信任存储**才能让所有端口复用同一次信任；Windows 可用 `certutil -user -addstore Root <shared-dir>/<host>.crt`，之后重启浏览器。preset 不自动修改系统信任状态。应用仓库的 `certs/` 仍应保持在 gitignore 中。

### `doctor`

```bash
npx @d-matrix/mf-preset doctor [projectRoot] [--env-file <path> --from <dir> [--to <repo>...]]
```

对 `rspack.config.js` / `.ts` 与 `package.json` 做静态文本检查：插件选型、`asyncStartup`、`exposes` 的键与路径、`shared`/`externals` 冲突、proxy 头。Rspack 会自动改写 import，裸 `antd` shared 键会被报告，前缀键 `antd/es/` 可接受；`createMFRspackConfig` 与 `sharedDependencies` 变量均被识别为合法配置形态。

传 `--env-file` 与 `--from` 时额外检查共享证书一致性：`--to` 列出的每个仓库都不得缺失、多出或篡改 `<host>.crt`/`<host>.key`，否则报 `CERT-SHARED-DRIFT`；省略 `--to` 时只检查当前仓库的 `certs/`。发现错误时退出码为 1。

## 模板

- `templates/rspack.config.js`：起始 Rspack 配置，声明 `mfName`、`uniqueName` 与 `buildMode` 后调用子应用完整配置工厂；本地域名来自 `.env` 的 `LOCAL_DEV_HOSTS`，脚手架会替换 `mfeReplaceMe` 占位名。
- `templates/workflow.yml`：CI 模板，包含 doctor 与发布后的环境校验。
