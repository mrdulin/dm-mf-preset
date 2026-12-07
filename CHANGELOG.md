# @d-matrix/mf-preset

## 0.3.2

### Patch Changes

- 5f2b132: 收紧 `dts` 入参校验，补全对象型 `dts` 的 TS 类型与 README 说明。

## 0.3.1

### Patch Changes

- 38ff633: 透传对象型 `dts` 配置，支持消费端设置 `consumeTypes.remoteTypeUrls` 拉取宿主生成的类型包。

## 0.3.0

### Minor Changes

- fc23cf1: feat: 共享基线新增 styled-components 5.3.0 singleton（宿主与子应用需对齐 5.3.0）

## 0.2.2

### Patch Changes

- feat(mf-preset): 将 antd 共享基线键调整为 antd/es/

## 0.2.1

### Patch Changes

- fc2f56d: 发布时注入 NPM_AUTHTOKEN 环境变量
- c498345: 共享基线新增 react-redux 7.2.1 singleton，宿主与全部子应用需同步升级以共用同一 Provider context。
