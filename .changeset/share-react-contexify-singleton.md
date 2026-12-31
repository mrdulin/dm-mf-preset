---
'@d-matrix/mf-preset': minor
---

共享依赖基线新增 `react-contexify`（`^6.0.0`）singleton。`react-contexify` 用模块级注册表维护已挂载菜单；宿主通过 MF exposes 提供给子应用的右键菜单 hook 在容器 runtime 执行，与宿主主 runtime 挂载的菜单组件各持一份 `react-contexify` 时，`contextMenu.show()` 落到空注册表，右键菜单静默不弹出。需先发布 preset，再由宿主与各子应用升级后生效。
