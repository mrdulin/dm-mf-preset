---
status: accepted
---

# CLI 路径不加载构建依赖（按需加载，不拆包）

`doctor` / `gen:cert` / `sync:cert` 的加载路径不再间接 require 构建期重依赖：共享依赖基线常量抽到 `src/shared-baseline.js`，本地域名解析抽到 `src/local-dev-hosts.js`，`shared-certs.js` 与 `doctor.js` 只引用这两个纯模块。CLI 仍保留 `@dotenvx/dotenvx`（用于按 `.env` 语义解析 `LOCAL_DEV_HOSTS`），不引入 `@rspack/core`、`@module-federation/enhanced`、`postcss`。不拆独立 CLI 包，也不把重依赖改回 `optionalDependencies` / `peerDependencies`。

## Why

需求是「不先 npm install 也能 `npx @d-matrix/mf-preset <命令>`」。拆成独立小包能真正减少 `npx` 下载体积，但要维护两个包的版本同步与发布流程，且 `npx @d-matrix/mf-preset <命令>` 的调用形态会失效、消费方 README 与 CI 模板都要改；把重依赖改成 optional/peer 又违背 ADR 0005「preset 自持构建依赖」的约定。实测 `npx` 首次仍会下载整包约 180 MB 临时目录，但其中 `@rspack` 49 MB、`@module-federation` 8.5 MB 是安装时刻成本，与 CLI 运行期加载无关；按需加载能防止 CLI 依赖链被构建模块的顶层 `require` 拉回重依赖。旧路径的重依赖来自 `shared-certs.js` 引用 `create-subapp-rspack-config.js`（顶层 `require('@rspack/core')`）；`doctor.js` 引用 `create-mf-rspack-config.js`，该模块顶层无重依赖（`@module-federation/enhanced` 在 `loadModuleFederation` 内按需加载），但为统一隔离也改为引用纯常量模块。

## Considered Options

- **拆出独立 `@d-matrix/mf-cli` 包，预设依赖或转调它**：拒绝，两个包需同步发版，且 `npx @d-matrix/mf-preset` 不再能直接执行命令；ADR 0005 所述内部工具链单包边界被打破。
- **把 `sass-embedded` / `@module-federation/enhanced` / loader 改为 `optionalDependencies` 或 `peerDependencies`**：拒绝，削弱 preset 自持依赖，走工厂的子应用需自行补齐，且 `npx` 不会因此减少下载。
- **连 `@dotenvx/dotenvx` 也去掉、自写 `.env` 解析**：拒绝，`LOCAL_DEV_HOSTS='{...}'` 的单引号包裹 JSON 语义必须与构建工厂一致，自写解析容易在转义/注释/多行值上分叉，收益仅约 3 MB。

## Consequences

- `cli.js` 的 `doctor` / `gen:cert` / `sync:cert` 全链路不触碰 `@rspack/core`、`@module-federation/enhanced`、`postcss`；构建工厂行为不变，`index.js` 导出面不变（`parseLocalDevHosts` / `resolveLocalDevHost` 从 `local-dev-hosts.js` 转出）。
- `test/cli-isolation.test.js` 拦截上述模块解析并运行真实 CLI，防止将来顶层 `require` 回归；已接入 `npm test`。
- 首次 `npx` 仍会安装整包依赖，属已知限制；`doctor` 在未安装 `@rspack/core` 的仓库可运行，但 preset 自身仍声明 `@rspack/core` 为 peer。
