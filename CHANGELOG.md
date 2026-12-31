# @d-matrix/mf-preset

## 0.13.0

### Minor Changes

- 38e498b: 共享依赖基线新增 `react-contexify`（`^6.0.0`）singleton。`react-contexify` 用模块级注册表维护已挂载菜单；宿主通过 MF exposes 提供给子应用的右键菜单 hook 在容器 runtime 执行，与宿主主 runtime 挂载的菜单组件各持一份 `react-contexify` 时，`contextMenu.show()` 落到空注册表，右键菜单静默不弹出。需先发布 preset，再由宿主与各子应用升级后生效。

## 0.12.3

### Patch Changes

- 6f5b8fa: CLI 路径不加载构建依赖：`doctor` / `gen:cert` / `sync:cert` 不再间接引入 `@rspack/core`、`@module-federation/enhanced`、`postcss`；文档中的免安装调用改为 `npx @d-matrix/mf-preset <命令>`。
- `gen:cert` 新增 `--if-empty` 选项：目标目录已有任何 `.crt`/`.key` 时报错退出且不覆盖，只允许空目录首次生成；脚手架模板的 `pnpm gen:cert` 即用此形态，后续用复制 `certs/` 目录复用同一套证书。默认行为不变（无条件覆盖），缺证书报错补充新项目可用 `pnpm gen:cert` 首次生成。

## 0.12.2

### Patch Changes

- 4336bfb: 修复 `remote` + `serve`（`dev:remote`）构建时拷贝 `postbuild.js` 触发 `ENOENT: no such file or directory, open '<app>/main/dist/postbuild.js'` 的问题：`serve` 产物在内存文件系统，磁盘产物目录不存在，拷贝插件在 `serve` 下不再注册，只在真实构建写盘时交付发布脚本。

## 0.12.1

### Patch Changes

- 1d0af65: 子应用 `CssExtractRspackPlugin` 提取的 CSS 产物文件名改为 `[name].[contenthash:8].css`（如 `styles.<hash>.css`），避免 CDN 长期缓存无哈希的 `styles.css` 导致新 JS 与旧 CSS 错配；MF 运行时自动引用新文件名，消费方无需手改 `<link>`。

## 0.12.0

### Minor Changes

- f37ae16: 子应用宿主 remote 改为在运行时按宿主页面 `window.SUBPATH` 注入的部署槽解析为 `/<部署槽>/mf-manifest.json`（如 RC 指向 `/quote-web-rc/mf-manifest.json`），不再写死 `/quote-web/`。`window.SUBPATH` 缺失、仍为占位符 `SUBPATH_OVERRIDE` 或不是路径段安全字符时保留构建期入口（prod 默认 `/quote-web/mf-manifest.json`，dev 仍为 `LOCAL_DEV_HOSTS` 推导的本地 host 地址）。需 preset 发版后各子应用升级并重建，RC / preview 槽才会指向同槽宿主 manifest。

## 0.11.1

### Patch Changes

- b4b2702: `remote-css-guard` 的 `CLASS_TOKEN` 支持 `\\.` 转义，修复生产 CSS Module 类名（如 `.\+xppZXTsbN8SiQCxgkVYiQ\=\=`）被误判为裸元素选择器导致 remote 构建失败的问题。

## 0.11.0

### Minor Changes

- ccd8220: 共享依赖基线新增 `react-dnd`（`^16.0.1`）与 `react-dnd-html5-backend`（`^16.0.1`）两个 singleton。`react-dnd` 的 `DndProvider` 依赖模块级 `refCount` 与 window 级单例 manager，`react-dnd-html5-backend` 的 setup 守卫也挂在 window 上；宿主与子应用各打一份时，内嵌子应用的列设置弹窗（`@dm/dmui-v4` 的 `ColumnsConfigTransfer`，`destroyOnClose`）关闭后会清空宿主仍在使用的单例，再次打开即抛出 `Cannot have two HTML5 backends at the same time`。需先发布 preset，再由宿主与各子应用升级后生效。

## 0.10.0

### Minor Changes

- 7b7f859: 子应用 `remoteEntry` 改为 `remoteEntry.[contenthash:8].js`，宿主 remote 改为读取不缓存的 `mf-manifest.json`（生产 `/quote-web/mf-manifest.json`，本地指向宿主 dev server 的同名文件），不再硬编码 `hostRemoteEntry.js`。入口内容变化才换文件名，避免 CDN 长期缓存旧入口；需与宿主及各子应用同批发布。`create-subapp-rspack-config` 模块内部导出 `HOST_REMOTE_ENTRY` 随之移除，改用 `HOST_REMOTE_MANIFEST`（该符号不属于 `index.js` 公共导出）。

## 0.9.5

### Patch Changes

- 收紧 remote CSS 裸全局规则判定：裸元素选择器一律判红，`dm-` 类只有在 hash 父级之后才放行；导出 `findForbiddenRules` 与 `RemoteCssGuardPlugin` 的类型声明。

## 0.9.3

### Patch Changes

- 484023e: `sync:cert` 冲突判定改为结构化问题类型，不再依赖中文提示子串；`templates/rspack.config.js` 补齐必填的 `buildMode`；缺少本地证书时的报错改为引导通过 `mf sync:cert` 分发；更新 ADR-0010 注记与文档，明确本地源码模块（store/history）不进入 MF shared，对齐宿主 ADR 0062 的 exposes 直连契约。

## 0.9.2

### Patch Changes

- 2916c14: `LOCAL_DEV_HOSTS` 改为只从应用根 `.env` 读取，与证书工具链的单一来源一致；`serve` 不再由工厂写入 `NODE_TLS_REJECT_UNAUTHORIZED`，改由调用方脚本显式设置；移除 `MF_CSS_TARGETS` 覆盖入口，`.css` 链、scss 链与压缩器共用固定的 `CSS_TARGETS` 常量。

## 0.9.1

### Patch Changes

- 共享依赖基线的 `requiredVersion` 直接以 `^` 范围字面量声明；移除 `toCompatibleRange`，`sharedVersions` 覆盖值改为原样使用。

## 0.9.0

### Minor Changes

- 721a87e: 扩展共享依赖基线：新增裸 `echarts`、`echarts-for-react`、`@d-matrix/icons-react` 与 `antdV4/` 前缀；`requiredVersion` 从精确版本改为 `^` 兼容范围。

## 0.8.0

### Minor Changes

- 本地 HTTPS 证书改为在项目外一次性生成并分发：`gen:cert` 支持 `--env-file` / `--out`，新增 `sync:cert` 按 `--to` 分发并校验冲突，`doctor` 新增 `CERT-SHARED-DRIFT` 跨仓库一致性检查。各应用仓库不再各自生成证书。

## 0.7.2

### Patch Changes

- `createSubAppRspackConfig` 显式关闭 `dts.generateTypes`：子应用只有 `./export-app` 一个 expose，宿主不消费子应用类型，生成过程只会拖慢构建。`serve` 从宿主拉取 `@mf-types.zip` 的 `consumeTypes` 保持不变。

## 0.7.1

### Minor Changes

- `createSubAppRspackConfig` 在 `remote + serve` 时按子应用自身的 `LOCAL_DEV_HOSTS` / `LOCAL_MFE_PORT` 生成绝对 `lazyCompilation.serverUrl`，使宿主跨源直连加载时 active-module 请求命中子应用 dev server；standalone 与 build 不受影响。

## 0.7.0

### Major Changes

- 本地开发域名唯一来源改为 `.env` 的 `LOCAL_DEV_HOSTS`：移除 `createSubAppRspackConfig` 的 `devHosts` 入参与 `SubAppIdentity.devHosts` 类型字段，缺配置即报错（无内置回落）；所有本地环境的 host remote 统一为绝对地址。新增 `mf gen:cert` 子命令，按 `LOCAL_DEV_HOSTS` 全部域名一次性生成本地 HTTPS 证书。

## 0.6.1

### Patch Changes

- 修复 remote 模式全局样式排除：rspack 1.7.12 的 `IgnorePlugin` 会把被排除的样式入口替换成运行时抛 `MODULE_NOT_FOUND` 的桩，导致宿主内嵌子应用加载即报错；改为把这些请求解析到空模块，保留 CSS 排除且不阻断产物加载。

## 0.6.0

### Minor Changes

- `createSubAppRspackConfig` 新增必需参数 `buildMode`（`BUILD_MODES.STANDALONE` / `BUILD_MODES.REMOTE`）。remote 模式以 `export-app` 为 entry、保留 expose、不生成 HTML，并忽略宿主已提供的 dmui-v4、antd v3 与 Tailwind 全局样式；standalone 模式保留 HTML 与全局样式。npm script 通过 `MF_BUILD_MODE` 传值，应用配置显式传参，preset 校验。导出 `BUILD_MODES` 与 `shouldIgnoreRemoteGlobalCss` 供消费方和测试复用。

## 0.5.3

### Patch Changes

- 子应用完整配置工厂新增可选 `devServerProxy`：按 rspack `devServer.proxy` 原生数组形状整体写入，仅在 `serve` 时生效，支持子应用独立本地联调连接后端服务。

## 0.5.2

### Patch Changes

- 子应用生产构建固定使用 `/quote-web/hostRemoteEntry.js` 作为宿主 remote，不再读取 `CONFIG_ENV`，修复 CI 未提供该变量时回落到本地 dev 地址导致 RUNTIME-008 的问题。

## 0.5.1

### Patch Changes

- 发布脚本与子应用配置工厂改用 dotenvx，移除 dotenv/dotenv-cli；Node 最低版本提升到 18.19。

## 0.5.0

### Minor Changes

- 新增 `createSubAppRspackConfig`：子应用只需声明 `devHosts`、`uniqueName`、`mfName`，构建、MF、本地开发与发布期配置全部由 preset 生成；发布脚本随产物交付，调用方式不变。删除已废弃的 `rspack.base` extends 入口。本次版本号随功能提交一并写入，跳过 `changeset version` 直接发布，理由见 ADR 0007。

## 0.4.1

### Patch Changes

- 将构建工具链降到 rspack 1.7.12，移除不再需要的 core overrides；模板与 fixture 显式写入 `'...'` 保留基础骨架，并同步 1.7.x 的 `extends` 数组替换语义与 CSS 分组产物说明。

## 0.4.0

### Minor Changes

- 共享构建骨架随 0.4.0 发布就绪：新项目模板默认通过 `extends` 继承基础配置，生成后可直接完成 CLI build；`@module-federation/enhanced` 由 preset 自持（`2.9.4`）并从 peer 声明移除，doctor 不再要求走工厂的项目安装插件包（绕过工厂直接构造 `ModuleFederationPlugin` 且未安装时仍会报 `CONFIG-PLUGIN`）；包以 `public` access 发布（npmjs 私有包需要付费方案，内网镜像只能拉公共包），「内部使用」靠约定，发布入口与凭证注入保持不变。

## 0.3.2

### Patch Changes

- 5f2b132: 收紧 `dts` 入参校验，补全对象型 `dts` 的 TS 类型与 README 说明。

## 0.3.1

### Patch Changes

- 38ff633: 透传对象型 `dts` 配置，支持消费端设置 `consumeTypes.remoteTypeUrls` 拉取宿主生成的类型包。

## 0.3.0

### Minor Changes

- fc23cf1: feat: 共享基线新增 styled-components 5.3.0 singleton（宿主与子应用需对齐 5.3.0）

## 0.2.2

### Patch Changes

- feat(mf-preset): 将 antd 共享基线键调整为 antd/es/

## 0.2.1

### Patch Changes

- fc2f56d: 发布时注入 NPM_AUTHTOKEN 环境变量
- c498345: 共享基线新增 react-redux 7.2.1 singleton，宿主与全部子应用需同步升级以共用同一 Provider context。
