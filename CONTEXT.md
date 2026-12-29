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

**子应用完整配置工厂**：
由 preset 提供的配置生成器：接收少量应用身份参数，产出子应用所需的完整构建配置，替代应用自持配置文件。与只覆盖静态部分的旧骨架不同，工厂对参数以外的构建、发布期配置全部负责。
_Avoid_: 通用配置、公共配置

**CLI 依赖隔离**：
`doctor` / `gen:cert` / `sync:cert` 的加载路径不引入构建期重依赖（`@rspack/core`、`@module-federation/enhanced`、`postcss`），由纯常量/纯函数模块与 CLI 模块之间直接引用保证；不涉及拆包，也不减少 `npx` 安装时刻的整包下载体积。见 ADR 0017。
_Avoid_: CLI 拆包、轻量 CLI 包、延迟 require 构建依赖

**应用身份参数**：
必须由子应用自己声明的取值：rspack 唯一名与联邦容器名。本地开发域名不属于其中——它从应用根 `.env` 的 `LOCAL_DEV_HOSTS` 读取。
_Avoid_: 应用配置、环境变量、DEV_HOSTS

**本地域名唯一来源**：
应用根 `.env` 里的 `LOCAL_DEV_HOSTS` JSON，按 `CONFIG_ENV` 取 host；是 dev serve 的 host 与 remote URL 的推导起点。证书文件名的域名来源见「共享开发证书」。未配置时直接报错，没有内置回落。
_Avoid_: DEV_HOSTS、个人覆盖、团队默认域名、共享 `.env`

**共享开发证书**：
在应用仓库外，按共享 `.env` 的 `LOCAL_DEV_HOSTS` 一次性生成的同一套 `.crt`/`.key`，由 preset 分发到各应用仓库；也可以在一套空 `certs/` 中首次生成后复制到其他仓库复用。浏览器信任由用户自行导入，不由 preset 修改系统信任存储。`gen:cert --if-empty` 只允许空目录首次生成，防止覆盖已复用的证书。
_Avoid_: 每应用自生成证书、共享证书仓库清单、trust:cert

**部署槽**：
同一套前端产物发布到不同 URL 目录时对应的目录前缀名（如 `quote-web`、`quote-web-rc`、`quote-web-preview`），由宿主发布产物在页面运行时提供；子应用据此在运行期解析同槽宿主 manifest（`/<部署槽>/mf-manifest.json`），生产构建只保留 `quote-web` 作为取不到槽信息时的默认回退，不把其他槽写死进产物。
_Avoid_: 环境、部署环境、灰度环境、CONFIG_ENV

**部署占位符**：
生产构建写入产物、发布阶段由 preset 提供的脚本统一替换的约定字面量（版本、环境与产物 publicPath）。开发构建写真实值，不进入替换流程；部署槽不由占位符承载。
_Avoid_: 环境变量占位符、构建变量、部署槽占位符

**裸全局 CSS 校验**：
remote 构建对提取后的 CSS 产物按选择器做静态检查，拒绝裸元素选择器与出现在 hash 父级之前的 `dm-` 全局类；`ant-` / `dmuiv4-` 前缀不单独拦截。这是为了封住 MF runtime 追加 `<link>` 与宿主注入顺序不固定时，同特异性规则谁后加载谁生效的风险。判定基于产物而非源码，因此嵌套在 hash 类下的 `:global` 会被放行；`@keyframes` / `@font-face` 内的选择器不参与判定。
_Avoid_: 运行时拦截 head.appendChild、按类名前缀一刀切

**通用配置骨架**：
历史概念：从宿主配置中下沉到 preset 的、与业务无关且可被子应用复用的静态构建配置部分：loader 链骨架、optimization、通用插件与 devServer 通用项。已被子应用完整配置工厂取代，仅用于描述旧消费方。
_Avoid_: 通用配置、公共配置

**宿主定制配置**：
只服务于宿主多入口、SharedWorker、产物拷贝、本地 proxy 与证书的配置，不属于预设。
_Avoid_: 宿主专属配置

**子应用本地联调代理**：
子应用不经过宿主、独立启动时用于连接本地后端服务的 dev server 代理规则。与宿主集成场景的「本地 proxy」是不同概念：后者服务于宿主转发，前者服务于子应用独立开发。
_Avoid_: 子应用 proxy、本地代理

**MF 专属配置**：
由 MF 工厂负责的容器名、exposes、remotes、shared、dts 等配置；在子应用路径下由完整配置工厂统一生成，应用不再单独声明。
_Avoid_: 容器配置、联邦配置

**共享依赖基线**：
preset 统一定义、所有消费方按同一版本契约经 MF share scope 复用同一模块实例的 singleton 依赖集合；新增或调整一项即构成跨仓契约，需 preset 发版后各消费方同步升级。基线上同时存在裸键与请求前缀键时，两者分别覆盖精确请求与深路径请求，不可互相替代。基线只收 npm 包，宿主本地源码模块不在其中。
_Avoid_: shared 配置、公共依赖清单

**本地源码模块单例**：
有实例身份的宿主本地源码模块（store、history 等）：不进入共享依赖基线，由宿主用 realm 级模块注册表包住后经 exposes 直出。见宿主 `docs/adr/README.md`（0060/0062）与 `apps/main/src/modules/bond/routes/CONTEXT.md`。
_Avoid_: 把 store/history 放进 shared、MF shared singleton 化本地模块

**参数化差异**：
历史概念：结构相同但取值随应用变化的配置曾由应用自持；在子应用完整配置工厂路径下，这些取值由 preset 按统一约定给出，应用只提供应用身份参数。
_Avoid_: 应用自有配置
