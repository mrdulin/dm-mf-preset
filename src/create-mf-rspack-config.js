const { CORS_HEADERS } = require('./dev-server-headers');

const DEFAULT_SHARED_VERSIONS = {
  react: '16.14.0',
  'react-dom': '16.14.0',
  'react-redux': '7.2.1',
  lodash: '4.17.21',
  moment: '2.29.4',
  // 裸 echarts 覆盖 echarts-for-react 全量入口；前缀键覆盖 echarts/core 等深路径
  echarts: '5.4.1',
  'echarts/': '5.4.1',
  'echarts-for-react': '3.0.2',
  'antd/es/': '3.25.0',
  // dmui-v4 的 antd 4 locale 由三方共用同一实例
  'antdV4/': '4.24.16',
  '@dm/dmui-v4': '1.4.6',
  '@d-matrix/icons-react': '0.100.0',
  // styled-components 作为 shared singleton，避免多实例导致样式注入冲突
  'styled-components': '5.3.0',
};

// 精确版本等价于「必须完全相等」，任一应用单独升补丁就会静默破坏 singleton 共享。
// 数字开头视为精确版本并加 ^；调用方显式传入的 semver 范围原样保留。
function toCompatibleRange(version) {
  return /^\d/.test(version) ? `^${version}` : version;
}

const DEFAULT_SHARED = Object.keys(DEFAULT_SHARED_VERSIONS).reduce((shared, name) => {
  shared[name] = { singleton: true, requiredVersion: toCompatibleRange(DEFAULT_SHARED_VERSIONS[name]) };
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
      result[name].requiredVersion = toCompatibleRange(versions[name]);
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
    filename: 'remoteEntry.js',
    experiments: { asyncStartup: true },
    manifest: true,
    dts: normalizeDts(opts.dts),
    bridge: { enableBridgeRouter: false },
    shareStrategy: 'loaded-first',
    exposes: opts.exposes || {},
    remotes: opts.remotes || {},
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
