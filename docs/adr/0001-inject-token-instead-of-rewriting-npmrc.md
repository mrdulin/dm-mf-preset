# 发布时注入环境变量，不写回 .npmrc

发布入口需要 npm registry 的 auth token。我们决定在发布进程启动时从本地环境文件加载 `NPM_AUTHTOKEN`，让 npm 原生展开 `.npmrc` 中的 `${NPM_AUTHTOKEN}` 占位符，而不是把真实 token 写回 `.npmrc`。原因是 `.npmrc` 被 git 跟踪，写回明文 token 有误提交风险，且 npm 本身已支持占位符展开。

## Considered Options

- **写回 `.npmrc`**：拒绝。`.npmrc` 被 git 跟踪，中断或误操作都可能把 token 留在工作区。
- **`npm config set`**：拒绝。会把 token 写入用户级配置，影响其他项目。
