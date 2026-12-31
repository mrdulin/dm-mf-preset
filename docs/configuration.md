# 配置说明

## 安装补充

`@module-federation/enhanced` 是本预设的依赖，使用工厂时无需单独安装；绕过工厂自行构造 `ModuleFederationPlugin` 的配置仍需自己装一份，否则 `npx @d-matrix/mf-preset doctor` 会报 `CONFIG-PLUGIN`。

## 子应用

**应用身份参数**（必须由子应用自己声明的取值）是 rspack 唯一名 `uniqueName` 与联邦容器名 `mfName`。本地开发域名不属于身份参数，它来自**本地域名唯一来源**：应用根 `.env` 中的 `LOCAL_DEV_HOSTS`（JSON，按 `CONFIG_ENV` 取 host），决定 dev serve host 与 remote URL。

```dotenv
CONFIG_ENV=dev
LOCAL_DEV_HOSTS='{"dev":"local.dev.example.com","qa":"local.qa.example.com","uat":"local.uat.example.com","prod":"local.example.com"}'
```

该来源是 dev serve 的 host 与 remote URL 的推导起点；当前 `CONFIG_ENV` 缺少对应键时直接报错，没有内置兜底。证书来自仓库外的**共享开发证书**，不从这里推导。

一个团队共享流程是在应用仓库外生成一份共享证书并分发到各应用（见 `docs/cli.md` 的 `gen:cert` / `sync:cert`）；应用仓库可用 `gen:cert --if-empty` 在没有任何证书时首次生成，后续通过复制 `certs/` 目录复用同一套证书。

子应用完整配置工厂从 `process.cwd()` 推导应用根，生成子应用所需的一切：`context`、`entry`（`./src/standalone.tsx`）、`output`（`main/dist`、内容哈希文件名、`uniqueName`）、swc/scss/CSS/asset 规则、`@` → `src` 别名、`optimization`、DefinePlugin（`NODE_ENV` / `API_ENV` / `CONFIG_ENV`）、`CssExtractRspackPlugin`（CSS 产物同样按 `[name].[contenthash:8].css` 命名，避免 CDN 长期缓存旧 `styles.css`）、`ProgressPlugin`、MF 插件（`remoteEntry` 文件名带 `[contenthash:8]`，宿主经 `mf-manifest.json` 解析消费方入口）、`HtmlRspackPlugin`（`./src/index.html`）、dev server 的 host/端口/HTTPS，以及 `postbuild.js` 的拷贝。

`uniqueName` 与 `mfName` 相互独立：前者是 rspack 产物标识，后者命名 MF 容器并作为 CSS Module 类名前缀。

## 宿主

底层 `createMFRspackConfig` 强制 `experiments.asyncStartup`、`manifest`、`shareStrategy: 'loaded-first'`、`shared` 基线、dev server 的 CORS 响应头与默认端口 3002，并透传 `runtimePlugins`（MF runtime plugin 路径或 `[path, options]` 元组数组）用于注入运行时能力；子应用完整配置工厂会自动注入部署槽解析插件。多入口、SharedWorker、诊断/增强插件等**宿主定制配置**（只服务于宿主、不属于本预设的配置）仍由宿主自行持有。

## 配置项

- **本地域名**：`LOCAL_DEV_HOSTS` 只在非生产构建读取，且只认应用根 `.env`（与 `gen:cert` / `sync:cert` / `doctor` 一致，不受 shell 同名变量影响）；`LOCAL_HOST_PORT` 与 `LOCAL_MFE_PORT` 覆盖默认 8000 / 3002 端口。`serve` 时会从解析出的宿主读取 `@mf-types.zip` 类型；本地自签证书的 TLS 放行由调用方 `dev` / `dev:remote` 脚本的 `NODE_TLS_REJECT_UNAUTHORIZED=0` 提供，工厂不改写进程环境；生产与 CI 构建不做这两件事。
- **子应用本地联调代理**（子应用独立启动时连接本地后端服务的 dev server 代理规则，区别于宿主集成场景的本地 proxy）：通过 `devServerProxy` 传入，数组形状与 Rspack `devServer.proxy` 原生一致（每项含 `context`、`target`、`pathRewrite`、`changeOrigin`、`secure` 等）。配置按原样整体写入，不合并、不逐项校验；只在 `serve` 生效，不进入生产/CI 构建。宿主集成的 proxy 留在宿主配置里。
- **共享依赖**：基线包含 `react`、`react-dom`、`react-redux`、`lodash`、`moment`、裸 `echarts` 与 `echarts/`、`echarts-for-react`、`antd/es/` 与 `antdV4/`、`@dm/dmui-v4`、`@d-matrix/icons-react`、`styled-components`、`react-dnd`、`react-dnd-html5-backend` 与 `react-contexify`，全部 `singleton: true`。`DEFAULT_SHARED_VERSIONS` 导出的值本身就是 `^` 开头的 semver 范围字面量；`shared` 按包深合并，`sharedVersions` 覆盖时原样使用调用方给的值（不再自动补 `^`），需写范围请显式写 `^`。MF shared 只适用于 npm 包；宿主本地源码模块（store/history 等实例身份模块）不得 shared 化，见宿主 `docs/adr/README.md`（0060/0062）。
- **类型声明**：子应用只暴露 `./export-app`，不生成自身类型（`generateTypes: false`）；宿主不消费子应用类型。`serve` 时仍从宿主拉取 `@mf-types.zip`，供本地类型检查使用；CI/部署构建不拉取。底层 `createMFRspackConfig` 的 `dts` 默认 `false`，需要生成类型的调用方显式传 `true` 或配置对象。
- **CSS**：目标固定为 `chrome >= 48`，`.css` 链、scss 链与 CSS 压缩器共用同一常量，不提供环境变量覆盖入口。`@rspack/core` 保持 peer（>= 1.7.4）；loader、sass、dotenvx 与 MF 插件由预设提供，应用无需重复安装。
- **部署占位符**（生产构建写入产物、发布阶段由预设脚本统一替换的约定字面量）：`VERSION_OVERRIDE`、`CONFIG_ENV_OVERRIDE`、`PUBLIC_PATH_OVERRIDE`。生产构建不读取 `CONFIG_ENV`；子应用宿主 remote 在运行时按宿主页面注入的部署槽解析为 `/<部署槽>/mf-manifest.json`（宿主为 MF 运行时提供 `window.SUBPATH`），无有效槽信息（本地 dev 或占位符未替换）时保留构建期入口：prod 默认 `dmWebFederation@/quote-web/mf-manifest.json`，dev 为 `LOCAL_DEV_HOSTS` 推导的本地 host 地址。manifest 不缓存，内部记录带 contenthash 的真实入口文件名。构建时预设把带环境白名单与应用 `package.json` 名称的 `postbuild.js` 拷到产物目录（`serve` 产物在内存，不拷贝），发布阶段可在该目录执行 `node postbuild.js version=<v> env=<env>`。开发构建写真实值，不进入替换流程。
- **不在预设内**：`ReactRefreshPlugin`、`RetryChunkLoadPlugin`、`RsdoctorRspackPlugin`、`TsCheckerRspackPlugin`、code-inspector 等诊断/增强插件，以及多入口与 SharedWorker，均属于宿主定制配置。

## 模板

- `templates/rspack.config.js`：起始 Rspack 配置，声明 `mfName`、`uniqueName` 与 `buildMode` 后调用子应用完整配置工厂；本地域名来自 `.env` 的 `LOCAL_DEV_HOSTS`，脚手架会替换 `mfeReplaceMe` 占位名。
- `templates/workflow.yml`：CI 模板，包含 doctor 与发布后的环境校验。
