const { CORS_HEADERS } = require('./dev-server-headers');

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
};

const DEFAULT_SHARED = Object.keys(DEFAULT_SHARED_VERSIONS).reduce((shared, name) => {
  shared[name] = { singleton: true, requiredVersion: DEFAULT_SHARED_VERSIONS[name] };
  return shared;
}, {});

const FORCED_DEV_SERVER = {
  allowedHosts: 'all',
  // 与基础配置共用同一份 CORS 头：子应用既继承骨架、又调用工厂时，两份值不会各说各话
  headers: CORS_HEADERS,
};

function buildSharedConfig(opts) {
  const versions = Object.assign({}, DEFAULT_SHARED_VERSIONS, opts.sharedVersions || {});
  const shared = Object.keys(DEFAULT_SHARED).reduce((result, name) => {
    result[name] = Object.assign({}, DEFAULT_SHARED[name]);
    if (versions[name] !== undefined) {
      result[name].requiredVersion = versions[name];
    }
    return result;
  }, {});

  for (const [name, config] of Object.entries(opts.shared || {})) {
    shared[name] = Object.assign({}, shared[name] || {}, config);
  }
  return shared;
}

function loadModuleFederation() {
  try {
    return require('@module-federation/enhanced/rspack');
  } catch (error) {
    const resolved = require.resolve('@module-federation/enhanced/rspack', { paths: [process.cwd()] });
    return require(resolved);
  }
}

// dts 只接受布尔 true 或配置对象；其余值统一降级为 false，避免脏值进入 enhanced 后触发难以定位的 schema 报错。
function normalizeDts(dts) {
  if (dts === true) return true;
  if (dts && typeof dts === "object" && !Array.isArray(dts)) return dts;
  return false;
}

function createMFRspackConfig(options) {
  const opts = options || {};
  if (!opts.name) {
    throw new Error('[mf-preset] options.name is required');
  }

  const { ModuleFederationPlugin, createModuleFederationConfig } = loadModuleFederation();
  const mfConfig = createModuleFederationConfig({
    name: opts.name,
    // 入口带 contenthash：内容变化才换文件名。消费方经不缓存的 mf-manifest.json
    // 读取 metaData.remoteEntry.name 定位真实入口，规避 CDN 长期缓存旧固定名入口。
    filename: 'remoteEntry.[contenthash:8].js',
    experiments: { asyncStartup: true },
    manifest: true,
    dts: normalizeDts(opts.dts),
    bridge: { enableBridgeRouter: false },
    shareStrategy: 'loaded-first',
    exposes: opts.exposes || {},
    remotes: opts.remotes || {},
    runtimePlugins: opts.runtimePlugins || [],
    shared: buildSharedConfig(opts),
  });

  return {
    plugins: [new ModuleFederationPlugin(mfConfig)],
    devServer: Object.assign(
      {},
      opts.devServer || {},
      { port: opts.port === undefined ? 3002 : opts.port },
      FORCED_DEV_SERVER,
    ),
  };
}

module.exports = { createMFRspackConfig, DEFAULT_SHARED, DEFAULT_SHARED_VERSIONS, FORCED_DEV_SERVER };
