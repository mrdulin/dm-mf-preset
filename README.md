# @d-matrix/mf-preset

Shared Rspack Module Federation preset, doctor and scaffolding for d-matrix MFEs.

## Install

```bash
npm install -D @d-matrix/mf-preset @rspack/core
```

`@module-federation/enhanced` is a preset dependency, so factory users do not install it. Configs that construct `ModuleFederationPlugin` directly (bypassing the factory) still need their own copy; without it `npx mf doctor` reports `CONFIG-PLUGIN`.

## Usage

子应用只需声明身份参数，其余构建、MF、本地开发与发布期配置由 preset 生成：

```js
const { createSubAppRspackConfig } = require('@d-matrix/mf-preset');

const DEV_HOSTS = {
  dev: 'local.dev.example.com',
  qa: 'local.qa.example.com',
  uat: 'local.uat.example.com',
  prod: 'local.example.com',
};

module.exports = createSubAppRspackConfig({
  devHosts: DEV_HOSTS,
  uniqueName: 'mfeExample',
  mfName: 'mfeExample',
});
```

宿主不消费该工厂，仍可使用底层 `createMFRspackConfig`：

```js
const { createMFRspackConfig } = require('@d-matrix/mf-preset');

module.exports = createMFRspackConfig({
  name: 'mfeExample',
  exposes: { './export-app': './src/export-app.tsx' },
  remotes: { provider: 'provider@https://cdn.example.com/mf-manifest.json' },
  port: 3002,
});
```

底层工厂强制 `experiments.asyncStartup`、`manifest`、`shareStrategy: 'loaded-first'`、共享依赖基线与 dev-server CORS 头。基线包含 `react`、`react-dom`、`react-redux`、`lodash`、`moment`、`echarts/`、`antd/es/`、`@dm/dmui-v4` 与 `styled-components` 5.3.0，全部 `singleton: true`。`dts` 默认是 `false`；传 `true` 或配置对象可恢复类型消费。`shared` 按包深合并，`sharedVersions` 可只改基线最低版本；默认值由 `DEFAULT_SHARED_VERSIONS` 导出。

## What the sub-app factory provides

`createSubAppRspackConfig` derives the app root from `process.cwd()` and generates a complete config: `context`, `entry` (`./src/standalone.tsx`), `output` (`main/dist`, content-hashed names, `uniqueName`), `experiments.asyncStartup`, swc/scss/CSS/asset rules, `resolve` aliases (`@` → `src`), `optimization`, `DefinePlugin` (`NODE_ENV`, `API_ENV`, `CONFIG_ENV`), `CssExtractRspackPlugin`, `ProgressPlugin`, MF plugins, `HtmlRspackPlugin` (`./src/index.html`), dev-server host/port/HTTPS, and the postbuild script copy.

`uniqueName` and `mfName` are independent: the first is the rspack output identifier, the second names the MF container and prefixes CSS Module class names. `devHosts` maps `CONFIG_ENV` to local hostnames; personal overrides come from `LOCAL_DEV_HOSTS` in the app-root `.env`, which is read only outside production. `LOCAL_HOST_PORT` and `LOCAL_MFE_PORT` override the default 8000/3002 ports. During `serve` the factory also consumes host types from `local.<env>:8000/@mf-types.zip` and relaxes TLS verification for the self-signed local certificate; production/CI builds do neither.

子应用独立 `serve` 需要连接本地后端时，可额外传 `devServerProxy`：数组形状与 rspack `devServer.proxy` 原生一致（每项含 `context`、`target`、`pathRewrite`、`changeOrigin`、`secure` 等），工厂原样整体写入，不合并也不逐项校验。该字段只在 `serve` 生效，build/CI 配置里不写；宿主集成场景的 proxy 仍由宿主自己维护。

The CSS baseline is `chrome >= 48`. Set `process.env.MF_CSS_TARGETS` before requiring the factory to change the `.css` chain, scss chain and CSS minimizer together. `@rspack/core` stays a peer (`>=1.7.4`); loaders, sass, dotenvx and the MF plugin are preset dependencies, so apps need not install them.

Production builds write `VERSION_OVERRIDE`-style deployment tokens (`VERSION_OVERRIDE`, `CONFIG_ENV_OVERRIDE`, `PUBLIC_PATH_OVERRIDE`) and always resolve the host remote to `/quote-web/hostRemoteEntry.js` without consulting `CONFIG_ENV`; only serve/dev builds derive a local host from `CONFIG_ENV` and `devHosts`. The preset copies `postbuild.js` into the output directory with the environment whitelist and the app's `package.json` name baked in; the release pipeline can keep invoking `node postbuild.js version=<v> env=<env>` from that directory. Development builds write real values and never enter the replacement step.

Host-only configuration remains absent: multi-entry, SharedWorker, and diagnostic/enhancement plugins (`ReactRefreshPlugin`, `RetryChunkLoadPlugin`, `RsdoctorRspackPlugin`, `TsCheckerRspackPlugin`, code-inspector). Host integration proxies stay in the host config; the sub-app's only dev-server extension point is `devServerProxy` for local development.

## Doctor

```bash
npx mf doctor [projectRoot]
```

Checks plugin selection, `asyncStartup`, `exposes` keys and paths, `shared`/`externals` conflicts, proxy headers, and the `rewrite-env` release script. With Rspack automatic import rewriting, a bare `antd` shared key is reported; the prefix key `antd/es/` is accepted. `createMFRspackConfig` and a `sharedDependencies` variable are recognised as valid config shapes. Exits 1 on errors. The checks are static text checks over `rspack.config.js`/`ts` and `package.json`.

## Templates

- `templates/rspack.config.js` — starting Rspack config: declares only `DEV_HOSTS`, `mfName` and `uniqueName`, then calls the sub-app factory. The scaffold replaces the `mfeReplaceMe` placeholder with the new container name.
- `templates/workflow.yml` — CI template with doctor and post-publish environment verification

## Release

Platform team owns releases. Copy `.env.example` to `.env` and set `NPM_AUTHTOKEN` to an npm access token. Then use `npm run changeset`, `npm run version:packages`, then `npm run release`. `npm run release` loads `.env` into the release process; a token already set in the environment takes precedence. An empty token fails the command immediately. Direct `npm publish` is not supported because it does not load `.env` — use `npm run release` instead. The package is published with `public` access (npmjs does not offer private packages on this account), which also lets the internal mirror (`registry.npmmirror.com`, the default registry in the sub-apps) serve it; internal-only use is a convention, not a registry restriction. Token injection and the release entry are unchanged.
