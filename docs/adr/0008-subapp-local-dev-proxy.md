---
status: accepted
---

# 子应用本地联调代理以白名单参数进入完整配置工厂

ADR-0006 把子应用配置收敛为工厂生成、应用侧只传三个身份参数，并拒绝了应用自持配置与 `extends`。但子应用独立 `serve` 时仍需要把本地请求转发到开发者机器上的后端服务，宿主集成场景的 proxy 不覆盖这个场景。我们决定给工厂增加一个可选参数 `devServerProxy`：数组形状沿用 rspack `devServer.proxy` 原生定义，工厂整体写入且只在 `serve` 生效；其他 rspack 字段仍不开放。

## Considered Options

- **应用侧二次修改工厂返回值 / 恢复 `extends` 骨架**：拒绝，推翻 ADR-0006 刚收敛的边界，且子应用 `rspack-config.test.ts` 禁止配置文件出现 `devServer:` 等构建字段。
- **通用覆盖参数（任意 rspack 字段可改）**：拒绝，等于把 preset 默认值降级成建议值；entry/output/CSS Module 前缀/MF 插件都有内部不变量，开放即破。
- **专用环境变量（类似 `MF_CSS_TARGETS`）**：拒绝，proxy 是结构化数组，环境变量只能传 JSON 字符串，且无法在配置层校验外层数组形状。

## Consequences

- 参数名刻意避开 `devServer:`，子应用那条文本断言测试无需修改。
- 只校验「必须是数组」，元素原样透传给 rspack：proxy 项形状很宽（`context`/`target` 可为数组或函数），逐项校验会误伤合法用法；代价是形状错误延迟到 rspack 运行时才暴露。
- 整体写入而非合并：preset 当前 devServer 没有 proxy 来源；未来 base 若内置 proxy，这个参数的语义需要重新审视。
- `doctor.js` 的 `DEV-SERVER-PROXY` 规则在 `usesPreset` 为真时不触发，新参数不会误报。
