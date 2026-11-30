# mf-preset 发布流程

这个 context 描述包发布到 npm registry 时涉及的术语与边界。

## Language

**发布入口**：
触发包发布到 registry 的命令。本项目受支持的发布入口是 `npm run release`，它会注入发布所需的凭证；直接调用 `npm publish` 不在支持范围内，使用者需自行提供凭证。

**环境变量注入**：
发布时把本地环境文件中的 token 加载进发布进程，由 npm 展开 registry 配置里的 token 占位符；过程中不改写被 git 跟踪的配置文件。
_Avoid_: 替换 .npmrc、写回 token
