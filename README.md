# @d-matrix/mf-preset

Shared Rspack Module Federation preset, doctor and scaffolding for d-matrix MFEs.

## Install

```bash
npm install -D @d-matrix/mf-preset @module-federation/enhanced @rspack/core
```

## Usage

```js
const { defineConfig } = require('@rspack/cli');
const { createMFRspackConfig } = require('@d-matrix/mf-preset');

module.exports = defineConfig(
  createMFRspackConfig({
    name: 'mfeExample',
    exposes: { './export-app': './src/export-app.tsx' },
    remotes: { provider: 'provider@https://cdn.example.com/mf-manifest.json' },
    port: 3002,
  }),
);
```

The factory enforces plugin-level `experiments.asyncStartup`, `manifest`, `shareStrategy: 'loaded-first'`, the shared dependency baseline, and dev-server headers required by the host's MF DevTools proxy. The baseline contains `react`, `react-dom`, `react-redux`, `lodash`, `moment`, `echarts/`, `antd/es/`, `@dm/dmui-v4`, and `styled-components` (5.3.0), all with `singleton: true`. Consumers (host and sub-apps) must align on styled-components 5.3.0 so the singleton is actually shared. `dts` defaults to `false`. Pass `dts: true` for the original behavior, or an options object such as `{ consumeTypes: { remoteTypeUrls: { <remoteName>: { zip: 'https://.../@mf-types.zip' } } } }` to configure type consumption. 0.3.1 keeps `dts: true` and omitted `dts` unchanged, so existing consumers including the host (`dts: true`) and fund-position (omitted) stay compatible.

`shared` entries are deep-merged per package: `shared: { lodash: { singleton: true } }` keeps the default `requiredVersion`. Use `sharedVersions` to change a baseline minimum without replacing the rest of that package's config, e.g. `sharedVersions: { 'echarts/': '5.5.0' }`. The defaults are exported as `DEFAULT_SHARED_VERSIONS`.

## Shared build skeleton (`extends`)

`@rspack/cli` >= 1.3.0 can inherit the preset's business-agnostic skeleton by package name:

```js
// rspack.config.js
const { createMFRspackConfig } = require('@d-matrix/mf-preset');

const mf = createMFRspackConfig({ name: 'mfeExample', port: 3002 });

module.exports = {
  extends: '@d-matrix/mf-preset/rspack.base',
  entry: './src/export-app.tsx',
  output: { uniqueName: 'mfeExample' },
  // Parametric rules stay in the app: swc (chrome target, React runtime, include), scss (CSS Module prefix),
  // postcss config path, Html plugin options, devServer host/port/certificate.
  module: { rules: [/* app's own swc / scss rules */] },
  plugins: mf.plugins,
  devServer: { ...mf.devServer, host: 'local.dev-example.com' },
};
```

The skeleton supplies `mode`, `target`, `devtool`, `cache`, `experiments.cache`, `stats`, `ignoreWarnings`, `optimization`, base `resolve.extensions`/alias, and `DefinePlugin` (`process.env.NODE_ENV`), `CssExtractRspackPlugin`, `ProgressPlugin`. `mode`/`devtool` follow `NODE_ENV` (`rspack build` defaults it to `production`; dev uses `eval-source-map`).

`optimization` mirrors the host's production baseline: `SwcJsMinimizerRspackPlugin` plus `LightningCssMinimizerRspackPlugin` (`targets: 'chrome >= 48'`, `errorRecovery: false`), and `splitChunks` with `chunks: 'all'` plus the `vendors` (CSS from `node_modules`) and `styles` (all css/scss, `enforce: true`, `priority: -10`) cache groups. Only the host-specific parts are dropped: the SharedWorker/container-name chunk filters stay in the host, the CSS target is 48 (the sub-app baseline) instead of the host's 49, and the `pdf-dist` minimizer exclusion is not carried over. `vendors` has no `enforce`, so it obeys the default `minSize`; `styles` outranks it only for files below that size, which therefore still end up in a separate `styles` chunk.

Turn the baseline off with simple values — `optimization: { minimize: false }`, `optimization: { splitChunks: false }`, or both. Array concatenation cannot delete entries: even `optimization: { minimizer: [] }` leaves the base plugins in the merged array; they are simply not run when `minimize` is false. The CSS target inside the minimizer cannot be overridden for the same reason — it is a fixed lower bound, so an app whose CSS chain targets something newer only gets extra downleveling.

Merge semantics come from the CLI (`rspack-merge`), not from this package: objects are deep-merged, arrays are concatenated base-first without deduplication, and simple values from the app win. Override with simple values (`mode`, `devtool`) or individual object fields (`experiments: { cache: false }`, `stats: { modules: true }`); array entries (`plugins`, `ignoreWarnings`, `resolve.extensions`) are appended, never replaced, so only list what the base does not already contain.

Two base defaults are worth knowing: `ignoreWarnings: [() => true]` silences all build warnings for parity with the host, and `process.env.NODE_ENV` is defined from `NODE_ENV`. The first registered definition of a key wins, so do not redefine `process.env.NODE_ENV` in the app.

Host-only configuration is deliberately absent: multi-entry, SharedWorker, asset copy, local proxies, and the diagnostic/enhancement plugins (`ReactRefreshPlugin`, `RetryChunkLoadPlugin`, `RsdoctorRspackPlugin`, `TsCheckerRspackPlugin`, code-inspector).

## Doctor

```bash
npx mf doctor [projectRoot]
```

Checks plugin selection, `asyncStartup`, `exposes` keys and paths, `shared`/`externals` conflicts, proxy headers, and the `rewrite-env` release script. With Rspack automatic import rewriting, a bare `antd` shared key is reported; the prefix key `antd/es/` is accepted. `createMFRspackConfig` and a `sharedDependencies` variable are recognised as valid config shapes. Exits 1 on errors. The checks are static text checks over `rspack.config.js`/`ts` and `package.json`.

## Templates

- `templates/rspack.config.js` — starting Rspack config
- `templates/workflow.yml` — CI template with doctor and post-publish environment verification

## Release

Platform team owns releases. Copy `.env.example` to `.env` and set `NPM_AUTHTOKEN` to an npm access token. Then use `npm run changeset`, `npm run version:packages`, then `npm run release`. `npm run release` loads `.env` into the release process; a token already set in the environment takes precedence. An empty token fails the command immediately. Direct `npm publish` is not supported because it does not load `.env` — use `npm run release` instead. The package is published to npmjs.com with `public` access.
