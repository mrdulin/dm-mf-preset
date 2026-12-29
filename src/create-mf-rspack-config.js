const { CORS_HEADERS } = require('./dev-server-headers');
const { DEFAULT_SHARED, DEFAULT_SHARED_VERSIONS } = require('./shared-baseline');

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
