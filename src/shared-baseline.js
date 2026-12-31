// 共享依赖基线常量：不依赖 @rspack/core / postcss 等构建依赖，
// 供 doctor 与构建工厂共用，保证 CLI 路径不因读取基线而加载重依赖。
// 值直接以 semver 范围字面量声明：精确版本（如 16.14.0）等价于「必须完全相等」，
// 任一应用单独升补丁就会静默破坏 singleton 共享，因此基线统一写 ^ 范围。
const DEFAULT_SHARED_VERSIONS = {
  react: '^16.14.0',
  'react-dom': '^16.14.0',
  'react-redux': '^7.2.1',
  lodash: '^4.17.21',
  moment: '^2.29.4',
  // 裸 echarts 覆盖 echarts-for-react 全量入口；前缀键覆盖 echarts/core 等深路径
  echarts: '^5.4.1',
  'echarts/': '^5.4.1',
  'echarts-for-react': '^3.0.2',
  'antd/es/': '^3.25.0',
  // dmui-v4 的 antd 4 locale 由三方共用同一实例
  'antdV4/': '^4.24.16',
  '@dm/dmui-v4': '^1.4.6',
  '@d-matrix/icons-react': '^0.100.0',
  // styled-components 作为 shared singleton，避免多实例导致样式注入冲突
  'styled-components': '^5.3.0',
  // react-dnd 的 DndProvider 用模块级 refCount 管理 window 级单例 manager，
  // HTML5Backend 的 setup 守卫也挂在 window 上；宿主与子应用各打一份时，
  // 子应用弹层关闭会把宿主仍在使用的单例清空，再次打开即触发双 backend 报错。
  'react-dnd': '^16.0.1',
  'react-dnd-html5-backend': '^16.0.1',
  // react-contexify 用模块级 Map 维护已挂载菜单；宿主主 runtime 挂菜单、expose 模块在容器 runtime 调 show 时，
  // 各持一份会让 show 落到空注册表，右键菜单静默不弹出。
  'react-contexify': '^6.0.0',
};

const DEFAULT_SHARED = Object.keys(DEFAULT_SHARED_VERSIONS).reduce((shared, name) => {
  shared[name] = { singleton: true, requiredVersion: DEFAULT_SHARED_VERSIONS[name] };
  return shared;
}, {});

module.exports = { DEFAULT_SHARED, DEFAULT_SHARED_VERSIONS };
