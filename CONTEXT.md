# mf-preset 的发布流程与构建配置边界

这个 context 描述包发布到 npm registry 时涉及的术语，以及预设与消费方之间构建配置的归属边界。

## Language

**发布入口**：
触发包发布到 registry 的命令。本项目受支持的发布入口是 `npm run release`，它会注入发布所需的凭证；直接调用 `npm publish` 不在支持范围内，使用者需自行提供凭证。

**环境变量注入**：
发布时把本地环境文件中的 token 加载进发布进程，由 npm 展开 registry 配置里的 token 占位符；过程中不改写被 git 跟踪的配置文件。
_Avoid_: 替换 .npmrc、写回 token

**内部使用包**：
由平台组维护、供 `@d-matrix` scope 内部使用的包，以 `public` access 发布（npmjs 私有包需要付费方案，且内网镜像只能拉公共包）；「内部」来自使用约定，不是 registry 权限。工具链依赖（loader、MF 插件）随包下发，不要求消费方各自锁定版本。
_Avoid_: 内部私有包、公开依赖

## 构建配置

**通用配置骨架**：
从宿主配置中下沉到 preset 的、与业务无关且可被子应用复用的静态构建配置部分：loader 链骨架、optimization、通用插件与 devServer 通用项。
_Avoid_: 通用配置、公共配置

**宿主定制配置**：
只服务于宿主多入口、SharedWorker、产物拷贝、本地 proxy 与证书的配置，不属于预设。
_Avoid_: 宿主专属配置

**MF 专属配置**：
由 MF 工厂负责的容器名、exposes、remotes、shared、dts 等配置，与通用配置骨架分离。
_Avoid_: 容器配置、联邦配置

**参数化差异**：
结构相同但取值随应用变化的配置（容器名、唯一名、swc 的 chrome target、React runtime、publicPath、应用自有 alias、带 CSS Module 前缀的 scss 规则），由应用在自己的配置里提供。骨架里与它们同类但需要默认值的项（静态 CSS 兼容目标、通用 alias）由预设给默认值，应用通过 `extends` 的简单值或约定的覆盖入口替换，不重复声明同类规则。
