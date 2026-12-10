---
status: accepted
---

# preset 内置插件与 loader 依赖，`@rspack/core` 保持 peer

preset 作为内部统一工具链包强绑定构建工具链：它自身的 `dependencies` 提供 css-loader、postcss-loader、sass-loader、sass-embedded、`@module-federation/enhanced` 以及它实际 import 的插件；应用侧不再安装这些包。包以 `public` access 发布（npmjs 私有包需要付费方案，内网镜像只能拉公共包），「内部」是使用约定而非 registry 权限。`@rspack/core` 例外，继续放在 `peerDependencies` 并提高到 `>=1.7.4`：核心若被 preset 与应用各装一份，插件对象可能来自不同核心实例。`@rspack/cli` 的 `extends` 自 v1.3.0 起可用，使用该能力的消费方必须已升级到该版本以上。

## Considered Options

- **连 `@rspack/core` 也进 `dependencies`**：拒绝，双核心实例风险大于安装便利。
- **只内置 loader，MF 插件继续走 peer**：拒绝，插件版本仍会漂移，达不到强绑定目标。

## Consequences

- CSS 与 sass 相关的 loader 在 0.3.x 之后的 slice 04 就已落进 `dependencies`，版本与宿主/子应用当前使用的保持一致（`css-loader` 5.2.6、`postcss-loader` 8.1.1、`sass-loader` 16.0.4、`sass-embedded` 1.83.4）。`postcss` 是 `postcss-loader` 的 peer，一并自持。
- 本仓库的 dev 树曾跑在 `@rspack/core` 2.x 上（由 `@rspack/cli` 决定），而上面几个 loader 的 `@rspack/core` 可选 peer 范围只到 1.x，当时靠仓库根 `devDependencies` 钉住 `@rspack/core@2.3.4` 并用 `overrides` 把这两个可选 peer 指向同一版本来消除 ERESOLVE。dev 树降级到 `@rspack/core@1.7.12` 后，1.x 原生落在 loader 的可选 peer 范围内，`overrides` 已删除。peer 声明仍为 `>=1.7.4`，不随 dev 树降级而收窄，消费方升到 2.x 不受限制。
- `@module-federation/enhanced` 在 0.4.0 从 `peerDependencies` 移入 `dependencies`（钉 `2.9.4`）：工厂从 preset 自身解析插件包，应用侧不再安装它。doctor 的 `CONFIG-PLUGIN` 随之不再要求走工厂的项目安装插件包；只有绕过工厂、直接 import 或构造 `ModuleFederationPlugin` 且应用未安装时才报错——那份 import 由应用的构建解析，preset 的依赖无法替代。（配置里找不到任何 MF 插件标记时的报错沿用原行为。）
