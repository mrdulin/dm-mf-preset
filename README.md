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
