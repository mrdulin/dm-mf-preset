---
status: accepted
---

# 将 react-dnd 与 react-dnd-html5-backend 纳入共享依赖基线

`DEFAULT_SHARED_VERSIONS` 新增 `react-dnd` 与 `react-dnd-html5-backend` 两项，要求 `^16.0.1`，与其他基线依赖一样 `singleton: true`。

## Why

`react-dnd` 的 `DndProvider` 用模块级 `refCount` 管理挂在 `window[Symbol.for('__REACT_DND_CONTEXT_INSTANCE__')]` 上的全局 manager：任一 `DndProvider` 卸载时若本模块实例的 `refCount` 归零，会把 window 上的单例置空，即使另一份模块实例（宿主或另一子应用）仍在持有该 manager。`react-dnd-html5-backend` 的 `setup()` 守卫 `window.__isReactDndBackendSetUp` 同样挂在 window 上。

宿主 `Page.tsx` 挂有全局 `<DndProvider backend={HTML5Backend}>`，由页签拖拽等持续保持 setup；`@dm/dmui-v4` 的 `ColumnsConfigTransfer` / `ColumnsConfig` 内部又各自包了一层 `<DndProvider backend={HTML5Backend}>`，且弹窗 `destroyOnClose: true`。当宿主与子应用因 `react-dnd` 未共享而各持一份模块实例时，子应用首次打开列设置弹窗会复用宿主单例，关闭时清空 window 单例，导致宿主 manager 仍占着 setup 守卫；再次打开会新建 manager，其 `HTML5Backend.setup()` 直接抛出 `Cannot have two HTML5 backends at the same time`。宿主原有页面因与 `@dm/dmui-v4` 共用同一份 `react-dnd` 而不触发，子应用迁移后才暴露。

## Considered Options

- **只在宿主或单个子应用声明 shared**：拒绝，react-dnd 的模块级 refCount 与 window 守卫要求宿主与所有消费方共享同一实例，局部声明无法消除副本。
- **子应用改用自己的 `ColumnsConfigTransfer` 实现或去掉 DndProvider**：拒绝，改动业务组件且偏离 `@dm/dmui-v4` 现有实现，其他子应用仍有同样隐患。
- **关闭弹窗时手动保留 window 单例**：拒绝，依赖 react-dnd 内部字段，升级即失效。

## Consequences

- 宿主与子应用通过 share scope 复用宿主那份 `react-dnd` 与 `react-dnd-html5-backend`，宿主对 html5 backend 的本地 pnpm patch 也随之作用到内嵌子应用；子应用 standalone 启动仍使用自己的副本。
- 这是共享依赖基线的跨仓契约变更：需先发布 preset，再由宿主与各子应用升级；未升级的子应用（如自带 `react-dnd` 的机构持仓）仍可能与宿主形成双副本。
- 若某子应用使用与 `^16.0.1` 不兼容的 react-dnd 版本，singleton 协商会退化为双份包，需在升级时同步版本。
