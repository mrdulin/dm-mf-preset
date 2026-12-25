---
"@d-matrix/mf-preset": minor
---

共享依赖基线新增 `react-dnd`（`^16.0.1`）与 `react-dnd-html5-backend`（`^16.0.1`）两个 singleton。`react-dnd` 的 `DndProvider` 依赖模块级 `refCount` 与 window 级单例 manager，`react-dnd-html5-backend` 的 setup 守卫也挂在 window 上；宿主与子应用各打一份时，内嵌子应用的列设置弹窗（`@dm/dmui-v4` 的 `ColumnsConfigTransfer`，`destroyOnClose`）关闭后会清空宿主仍在使用的单例，再次打开即抛出 `Cannot have two HTML5 backends at the same time`。需先发布 preset，再由宿主与各子应用升级后生效。
