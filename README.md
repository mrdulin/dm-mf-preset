# @d-matrix/mf-preset

通用的 Rspack Module Federation 配置预设、诊断工具与脚手架。

## 安装

```bash
npm install -D @d-matrix/mf-preset @rspack/core
```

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

**应用身份参数**（必须由子应用自己声明的取值）是 rspack 唯一名 `uniqueName` 与联邦容器名 `mfName`。本地开发域名来自应用根 `.env` 的 `LOCAL_DEV_HOSTS`：

```dotenv
CONFIG_ENV=dev
LOCAL_DEV_HOSTS='{"dev":"local.dev.example.com","qa":"local.qa.example.com","uat":"local.uat.example.com","prod":"local.example.com"}'
```

一个团队共享流程是先由 preset 在应用仓库外生成一份共享证书并分发到各应用，见 [docs/cli.md](docs/cli.md) 的 `gen:cert` / `sync:cert`；新脚手架项目也可用 `pnpm gen:cert`（即 `gen:cert --if-empty`）在空 `certs/` 中首次生成后复制给其他项目复用。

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

## CLI

```bash
npx @d-matrix/mf-preset doctor
npx @d-matrix/mf-preset gen:cert --env-file ../dev-certs.env --out ../mf-dev-certs
npx @d-matrix/mf-preset gen:cert --if-empty
npx @d-matrix/mf-preset sync:cert --env-file ../dev-certs.env --from ../mf-dev-certs --to ../dm-mfe-institution-position
```

## 文档

- [docs/configuration.md](docs/configuration.md)：配置说明、共享依赖、CSS、类型声明、部署占位符与模板
- [docs/cli.md](docs/cli.md)：`gen:cert`（含 `--if-empty`）、`sync:cert`、`doctor` 的参数与行为
- [docs/adr/](docs/adr/)：架构决策记录
