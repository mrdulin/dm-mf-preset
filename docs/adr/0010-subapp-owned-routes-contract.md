# 子应用自有路由契约：preset 只定约定，脚手架给示例

> 更新（2026-12-15）：`history` 经 bridge props 注入的约定已被宿主 ADR 0062 取代（子应用直连 `dmWebHost/common/history` expose）；本文其余结论保留为历史记录。

子应用从「零路由、宿主传 `view`」改为「子应用用宿主 history 声明 React Router v5 路由」。决定：preset 继续保持 `bridge.enableBridgeRouter: false`，不新增运行时 helper；路由壳由每个子应用（含脚手架模板）内联 `<Router history={history}>` 实现；脚手架新增 `{{routeBase}}` 参数与两个示例路由，模板依赖白名单纳入 `react-router-dom@5.1.2`、`@types/react-router-dom@5.1.2`、`history@4.10.1`。

## Considered Options

- **preset 发布 `<HostRouter>` 运行时 helper**：preset 当前只发布构建配置（普通 `.js`，无构建步骤），发浏览器运行时模块要处理 deep import、React peer 与打包链；Q5 选择模板内联，拒绝。
- **打开 `enableBridgeRouter` 走自动 basename**：宿主为 hash history 时会推导出 `/#/...` 的 basename，与 `BrowserRouter` 读到的部署路径不匹配；且 alias 全局影响所有子应用。拒绝。

## Consequences

- 所有新生成子应用默认带完整路径示例路由，生成后把 `{{routeBase}}` 改为宿主路径前缀。
- Host 必须在 bridge props 中传 `history` 单例；子应用不再接收 `view`/`pathname`。
- preset 配置与 `bridge.enableBridgeRouter: false` 保持原样，避免扩大回归面。
