# @d-matrix/mf-preset

Shared Rspack Module Federation preset, doctor and scaffolding for d-matrix MFEs.

## Install

```bash
npm install -D @d-matrix/mf-preset @rspack/core
```

`@module-federation/enhanced` is a preset dependency, so factory users do not install it. Configs that construct `ModuleFederationPlugin` directly (bypassing the factory) still need their own copy; without it `npx mf doctor` reports `CONFIG-PLUGIN`.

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

The skeleton supplies `mode`, `target`, `devtool`, `cache`, `experiments.cache`, `stats`, `ignoreWarnings`, `optimization`, base `resolve.extensions`/alias, `module.rules` for `.css` and assets, `resolveLoader`, `devServer` (CORS headers, overlay off, `historyApiFallback`), and `DefinePlugin` (`process.env.NODE_ENV`), `CssExtractRspackPlugin`, `ProgressPlugin`. `mode`/`devtool` follow `NODE_ENV` (`rspack build` defaults it to `production`; dev uses `eval-source-map`).

The `.css` chain is `CssExtractRspackPlugin.loader` → `css-loader` → `builtin:lightningcss-loader` → `postcss-loader`; the asset rules mirror the host (images `asset` with an 8 KB inline threshold, fonts and `.wasm` as `asset/resource`). Only `.css` is handled here: the scss rule (CSS Module prefix) and the swc rule stay in the app, because the CLI concatenates `module.rules` and a second rule for the same file would double-process it. PostCSS config is not path-pinned; `postcss-loader` discovers the app's `postcss.config.js` from the CSS file's directory upwards.

The CSS loaders and the sass implementation are preset dependencies (`css-loader` 5.2.6, `postcss`, `postcss-loader` 8.1.1, `sass-loader` 16.0.4, `sass-embedded`), so apps install neither; the versions match what the host and the sub-apps use today, so a migrating app can drop its own copies without changing loader behaviour. The `.css` chain references them by absolute `require.resolve` path, and `resolveLoader.alias` maps the bare names to the same resolved paths, so an app's own scss rule can keep writing `use: ['css-loader', 'sass-loader']` without installing them. The alias (rather than a `resolveLoader.modules` directory) also works under pnpm's virtual store, where the preset's dependencies do not share one `node_modules` directory. `@rspack/core` stays a peer (`>=1.7.4`): plugins and loaders must come from the app's single core instance.

The CSS baseline is `chrome >= 48` (the sub-app baseline; the host uses 49). To override it, set `process.env.MF_CSS_TARGETS` before the CLI loads the inherited config — i.e. at the top of the app's own `rspack.config.js`, which the CLI executes first:

```js
process.env.MF_CSS_TARGETS = 'chrome >= 60';
module.exports = { extends: '@d-matrix/mf-preset/rspack.base' /* ... */ };
```

One value drives both the static chain and the CSS minimizer, so a raised target is not downleveled again at minification time. The value cannot be overridden through merge: it is baked into the base `rules`/`minimizer` arrays, and arrays are only concatenated.

`optimization` mirrors the host's production baseline: `SwcJsMinimizerRspackPlugin` plus `LightningCssMinimizerRspackPlugin` (`targets` from `MF_CSS_TARGETS`, `errorRecovery: false`), and `splitChunks` with `chunks: 'all'` plus the `vendors` (CSS from `node_modules`) and `styles` (all css/scss, `enforce: true`, `priority: -10`) cache groups. Only the host-specific parts are dropped: the SharedWorker/container-name chunk filters stay in the host, the CSS target is 48 (the sub-app baseline) instead of the host's 49, and the `pdf-dist` minimizer exclusion is not carried over. `vendors` has no `enforce`, so it obeys the default `minSize`; rspack does not count size for the `css/mini-extract` modules produced by the `css-loader` chain, so in practice extracted CSS lands in the `styles` chunk (same effective behavior as the host config). `styles` also has `enforce`, which is why it can still split files below the default `minSize`.

Turn the baseline off with simple values — `optimization: { minimize: false }`, `optimization: { splitChunks: false }`, or both. Array concatenation cannot delete entries: even `optimization: { minimizer: [] }` leaves the base plugins in the merged array; they are simply not run when `minimize` is false.

Merge semantics come from the CLI (`rspack-merge`), not from this package: objects are deep-merged, arrays are concatenated base-first without deduplication, and simple values from the app win. Override with simple values (`mode`, `devtool`) or individual object fields (`experiments: { cache: false }`, `stats: { modules: true }`); array entries (`plugins`, `ignoreWarnings`, `resolve.extensions`) are appended, never replaced, so only list what the base does not already contain.

`devServer` follows the same object merge, so the base contributes the CORS headers, `client.overlay` and `historyApiFallback` while the app keeps its own `host`, `port`, certificate (`server`) and `proxy`; apps only override what differs, e.g. `devServer: { client: { overlay: { warnings: true } } }` keeps `errors: false` from the base. Merging can only override, never delete: an inherited `devServer` key cannot be removed, which is why the base defaults are limited to values every app can live with.

Two base defaults are worth knowing: `ignoreWarnings: [() => true]` silences all build warnings for parity with the host, and `process.env.NODE_ENV` is defined from `NODE_ENV`. The first registered definition of a key wins, so do not redefine `process.env.NODE_ENV` in the app.

Host-only configuration is deliberately absent: multi-entry, SharedWorker, asset copy, local proxies, and the diagnostic/enhancement plugins (`ReactRefreshPlugin`, `RetryChunkLoadPlugin`, `RsdoctorRspackPlugin`, `TsCheckerRspackPlugin`, code-inspector).

## Doctor

```bash
npx mf doctor [projectRoot]
```

Checks plugin selection, `asyncStartup`, `exposes` keys and paths, `shared`/`externals` conflicts, proxy headers, and the `rewrite-env` release script. With Rspack automatic import rewriting, a bare `antd` shared key is reported; the prefix key `antd/es/` is accepted. `createMFRspackConfig` and a `sharedDependencies` variable are recognised as valid config shapes. Exits 1 on errors. The checks are static text checks over `rspack.config.js`/`ts` and `package.json`.

## Templates

- `templates/rspack.config.js` — starting Rspack config: inherits the skeleton via `extends` and keeps only the app's own pieces (entry/output, swc, the CSS Module scss rule, MF plugins/devServer). The scaffold replaces the `mfeReplaceMe` placeholder with the new container name. A project generated from it builds with the CLI as-is.
- `templates/workflow.yml` — CI template with doctor and post-publish environment verification

## Release

Platform team owns releases. Copy `.env.example` to `.env` and set `NPM_AUTHTOKEN` to an npm access token. Then use `npm run changeset`, `npm run version:packages`, then `npm run release`. `npm run release` loads `.env` into the release process; a token already set in the environment takes precedence. An empty token fails the command immediately. Direct `npm publish` is not supported because it does not load `.env` — use `npm run release` instead. The package is published with `public` access (npmjs does not offer private packages on this account), which also lets the internal mirror (`registry.npmmirror.com`, the default registry in the sub-apps) serve it; internal-only use is a convention, not a registry restriction. Token injection and the release entry are unchanged.
