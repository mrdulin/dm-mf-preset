---
status: accepted
---

# 将 react-contexify 纳入共享依赖基线

`DEFAULT_SHARED_VERSIONS` 新增 `react-contexify: '^6.0.0'`，与其他基线依赖一样 `singleton: true`。

## Why

`react-contexify` 6.0.0 在模块顶层创建菜单事件注册表（`const eventBus = createEventBus()`，`Map<menuId, Set<handler>>`），`Menu` 组件挂载时向该注册表注册监听，`contextMenu.show()` 向同一注册表 emit。

宿主通过 MF exposes 向子应用提供右键菜单 hook（`useIssuerContextMenu` / `useBondContextMenu`）。expose 模块在**容器 runtime** 再执行一次顶层代码，其依赖的 `react-contexify` 也在容器 runtime 模块缓存里各有一份；而宿主全局菜单组件（`DefaultIssuerContextMenu` / `DefaultBondContextMenu`）由宿主主 runtime 的 `Page.tsx` 挂载。两份 `react-contexify` 的注册表互不可见，子应用表格右键调用 `contextMenu.show()` 时容器 runtime 的注册表里没有任何菜单监听，表现为右键菜单静默不弹出、控制台无报错。宿主原有页面因 hook 与菜单同在宿主主 runtime，不触发。

## Considered Options

- **只在宿主或单个子应用声明 shared**：拒绝，模块级注册表要求两个 runtime 共享同一实例；按既有约定共享基线只在 preset 定义，不能在应用侧本地声明。
- **把菜单组件暴露给子应用、由子应用渲染第二份菜单**：拒绝，会把整套菜单实现（雷达子菜单、自选分组弹窗、发行人计划弹窗等）带进 `./components` 类型桶，显著增大所有子应用的 expose 同步加载体积，且需要每个使用右键菜单的子应用自行挂载宿主菜单。
- **用 realm 注册表包住 react-contexify 的 `contextMenu`**：拒绝，react-contexify 是 npm 包而非宿主本地源码模块，且注册表是库内部私有状态，包装层无法让主 runtime 已挂载的 `Menu` 组件与容器 runtime 的 `show` 共享事件总线。

## Consequences

- 宿主主 runtime 与容器 runtime 经 share scope 复用同一份 `react-contexify`，模块级菜单注册表统一，被打包的 expose hook 能唤起宿主挂载的菜单。
- 这是共享依赖基线的跨仓契约变更：需先发布 preset，再由宿主与各子应用升级；未升级的消费方仍可能持有两份 `react-contexify`。
- 子应用自身未直接依赖 `react-contexify` 时，基线项仅作为宿主共享实例的协商声明，不影响子应用构建与产物。
