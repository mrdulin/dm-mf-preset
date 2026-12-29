// 子应用完整配置工厂：应用只提供身份参数，构建、MF、本地开发与发布期配置全部由此生成。
// 应用根从 process.cwd() 推导：rspack CLI 从应用根启动，preset 的 CLI 夹具也以夹具根为 cwd。
const fs = require('fs');
const path = require('path');
const rspack = require('@rspack/core');
const dotenvx = require('@dotenvx/dotenvx');
const { createMFRspackConfig } = require('./create-mf-rspack-config');
const { DEFAULT_HOST_DEPLOY_SLOT, HOST_REMOTE_MANIFEST, HOST_REMOTE_NAME } = require('./host-remote');
const createBaseRspackConfig = require('./rspack-base-config');
const { RemoteCssGuardPlugin } = require('./remote-css-guard');

const CONFIG_ENVS = [
  'dev', 'alpha', 'qa', 'qa2', 'qa2alpha', 'qa2beta', 'gamma', 'delta', 'zeta',
  'uat', 'uat2', 'uat2alpha', 'uat2beta', 'uatalpha', 'uatbeta', 'uatgamma',
  'uatdelta', 'uatzeta', 'beta', 'prod',
];
const HOST_REMOTE_DEPLOY_SLOT_PLUGIN_PATH = path.resolve(__dirname, 'host-remote-deploy-slot-plugin.js');
const BUILD_MODES = { STANDALONE: 'standalone', REMOTE: 'remote' };
// remote 模式下宿主已提供这些全局样式；子应用再次注入会因后加载覆盖宿主自定义规则。
// 只匹配样式入口，不忽略 antd 组件本身的 JS 模块。
const REMOTE_GLOBAL_CSS_PATTERNS = [
  /@dm\/dmui-v4\/dist\/dmui-v4\.css$/,
  /antd\/dist\/antd\.css$/,
  /antd\/(es|lib)\/[^/]+\/style(?:\/css|\/index\.css)?$/,
  /tailwindcss\/tailwind\.css$/,
];

function shouldIgnoreRemoteGlobalCss(resource, context) {
  const identifier = `${context || ''}/${resource || ''}`.replace(/\\/g, '/');
  return REMOTE_GLOBAL_CSS_PATTERNS.some((pattern) => pattern.test(identifier));
}

// rspack 1.7.12 的 IgnorePlugin 会把被忽略的模块替换成运行时抛 MODULE_NOT_FOUND 的桩；
// 全局样式是副作用导入，改成解析到空模块，既排除宿主已提供的 CSS，也不会让远端产物加载即崩。
// 先用请求前缀筛一遍，避免把每条 import 都送进 shouldIgnoreRemoteGlobalCss 拼字符串。
const REMOTE_GLOBAL_CSS_REQUEST_PREFIX = /^(@dm\/dmui-v4\/|antd\/|tailwindcss\/)/;

function createRemoteGlobalCssReplacementPlugin() {
  const emptyStyle = path.resolve(__dirname, 'empty-style.js');
  return new rspack.NormalModuleReplacementPlugin(REMOTE_GLOBAL_CSS_REQUEST_PREFIX, (resource) => {
    if (shouldIgnoreRemoteGlobalCss(resource.request, resource.context)) {
      resource.request = emptyStyle;
    }
  });
}

// 纯 hostname：禁止协议、端口、路径与空白，只允许字母数字、连字符和点分隔的标签。
const LOCAL_DEV_HOST_PATTERN = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i;

function assertConfigEnv(name, value) {
  if (!value) return;
  if (!CONFIG_ENVS.includes(value)) {
    throw new Error(`[config-env] ${name}="${value}" 不是合法环境；合法值：${CONFIG_ENVS.join(', ')}`);
  }
}

function parseLocalDevHosts(value) {
  if (!value) return {};
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`[local-dev-hosts] LOCAL_DEV_HOSTS 不是合法 JSON：${value}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`[local-dev-hosts] LOCAL_DEV_HOSTS 必须是以环境名为 key 的对象：${value}`);
  }
  for (const host of Object.values(parsed)) {
    if (typeof host !== 'string' || !LOCAL_DEV_HOST_PATTERN.test(host)) {
      throw new Error(`[local-dev-hosts] LOCAL_DEV_HOSTS 的值必须是纯 hostname：${value}`);
    }
  }
  return /** @type {Record<string, string>} */ (parsed);
}

function resolveLocalDevHost(configEnv, localDevHosts) {
  const host = localDevHosts[configEnv];
  if (!host) {
    throw new Error(
      `[local-dev-hosts] CONFIG_ENV="${configEnv}" 在 LOCAL_DEV_HOSTS 中没有对应的本地开发域名；可选：${Object.keys(localDevHosts).join(', ') || '（空）'}`,
    );
  }
  return host;
}

function resolveLocalHostTypesUrls(host, hostPort) {
  const zip = `https://${host}:${hostPort}/@mf-types.zip`;
  return { zip, api: zip.replace(/\.zip$/, '.d.ts') };
}

function resolveLocalPort(name, value, fallback) {
  if (!value) return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`[local-port] ${name}="${value}" 不是合法端口`);
  }
  return port;
}

function readAppName(cwd) {
  const manifestPath = path.resolve(cwd, 'package.json');
  try {
    const name = JSON.parse(fs.readFileSync(manifestPath, 'utf8')).name;
    if (typeof name === 'string' && name) return name;
  } catch {
    // 落到下面的统一报错，避免把 JSON 解析异常暴露成难以定位的栈
  }
  throw new Error(`[mf-preset] 无法从 ${manifestPath} 读取 package.json.name，发布脚本无法确定部署目录名`);
}

function readDevCert(cwd, host, extension) {
  const certPath = path.resolve(cwd, 'certs', `${host}.${extension}`);
  if (!fs.existsSync(certPath)) {
    throw new Error(
      `[dev-server] 缺少本地开发证书 ${certPath}；请从共享证书目录用 mf sync:cert 分发，或切换 CONFIG_ENV 到已有证书的环境。`,
    );
  }
  return fs.readFileSync(certPath);
}

// 发布脚本源码随 preset 发布；复制时把环境白名单与默认部署目录名烘焙进去，
// 产物目录里的脚本不依赖 preset 或应用源码，外部流水线调用方式保持不变。
class CopyPostbuildScriptPlugin {
  constructor(appName) {
    this.appName = appName;
  }

  apply(compiler) {
    compiler.hooks.afterEmit.tap('CopyPostbuildScriptPlugin', () => {
      const source = fs
        .readFileSync(path.resolve(__dirname, 'postbuild.js'), 'utf8')
        .replace('/* 环境清单注入点 */ []', JSON.stringify(CONFIG_ENVS))
        .replace("/* 应用目录名注入点 */ ''", JSON.stringify(this.appName));
      fs.writeFileSync(path.resolve(compiler.options.output.path, 'postbuild.js'), source);
    });
  }
}

function createSubAppRspackConfig(options) {
  const opts = options || {};
  if (!opts.uniqueName || typeof opts.uniqueName !== 'string') {
    throw new Error('[mf-preset] options.uniqueName is required');
  }
  if (!opts.mfName || typeof opts.mfName !== 'string') {
    throw new Error('[mf-preset] options.mfName is required');
  }
  // 白名单参数只校验外层数组形状：proxy 项的形状由 rspack 决定，逐项校验会挡掉合法的高级用法
  if (opts.devServerProxy !== undefined && !Array.isArray(opts.devServerProxy)) {
    throw new Error('[mf-preset] options.devServerProxy 必须是数组');
  }
  if (!Object.values(BUILD_MODES).includes(opts.buildMode)) {
    throw new Error('[mf-preset] buildMode 必须是 standalone 或 remote');
  }
  const isRemoteBuild = opts.buildMode === BUILD_MODES.REMOTE;

  const cwd = process.cwd();
  const isProduction = process.env.NODE_ENV === 'production';
  const isServe = process.argv.includes('serve');
  const base = createBaseRspackConfig();

  // dotenvx 必须早于所有 CONFIG_ENV 派生值；生产构建由发布脚本注入环境，不读本地 .env。
  // quiet 抑制 dotenvx 默认的注入摘要；缺失 .env 等错误仍会输出。
  const envPath = path.resolve(cwd, '.env');
  if (!isProduction) {
    dotenvx.config({ path: envPath, quiet: true });
    assertConfigEnv('CONFIG_ENV', process.env.CONFIG_ENV);
    assertConfigEnv('API_ENV', process.env.API_ENV);
  }

  const configEnv = process.env.CONFIG_ENV || 'dev';
  // 与 gen:cert / sync:cert / doctor 一致：域名只认应用根 .env，不受 shell 同名变量影响。
  const localDevHosts = isProduction
    ? {}
    : parseLocalDevHosts(dotenvx.parse(fs.readFileSync(envPath, 'utf8'), { processEnv: {} }).LOCAL_DEV_HOSTS);
  const localHostPort = resolveLocalPort('LOCAL_HOST_PORT', process.env.LOCAL_HOST_PORT, 8000);
  const localMfePort = resolveLocalPort('LOCAL_MFE_PORT', process.env.LOCAL_MFE_PORT, 3002);
  // 生产构建与 CONFIG_ENV 无关：发布环境由 postbuild 的 env 参数决定，CI 不提供 CONFIG_ENV。
  // 若沿用本地推导，CONFIG_ENV 缺失会回落到 dev，把宿主 remote 写成不可达的本地域名。
  const localDevHost = isProduction ? undefined : resolveLocalDevHost(configEnv, localDevHosts);
  // LOCAL_DEV_HOSTS 是唯一来源，所有本地环境的 remote 都指向宿主绝对地址；
  // 生产保留部署目录的宿主 manifest 作为回退，运行时会按宿主页面注入的部署槽改写 entry。
  const hostRemote = isProduction
    ? `/${DEFAULT_HOST_DEPLOY_SLOT}/${HOST_REMOTE_MANIFEST}`
    : `https://${localDevHost}:${localHostPort}/${HOST_REMOTE_MANIFEST}`;

  // 本地 serve 从宿主 local.* 下载类型，地址用自签证书。
  // 放行自签证书由调用方的 dev script 显式设置，工厂不改写进程环境。
  const htmlVersion = isProduction ? 'VERSION_OVERRIDE' : '0.1.0';
  const htmlConfigEnv = isProduction ? 'CONFIG_ENV_OVERRIDE' : process.env.CONFIG_ENV || 'dev';
  const appName = readAppName(cwd);
  // 子应用只暴露 export-app，宿主用手写通配声明解析，不消费子应用自身类型；
  // generateTypes 必须显式为 false——省略该键会被 MF 插件按默认值重新开启。
  const hostTypesDts = {
    generateTypes: false,
    ...(isServe
      ? {
          consumeTypes: {
            typesOnBuild: true,
            consumeAPITypes: false,
            abortOnError: false,
            remoteTypeUrls: {
              dmWebFederation: {
                alias: 'dmWebHost',
                ...resolveLocalHostTypesUrls(localDevHost, localHostPort),
              },
            },
          },
        }
      : {}),
  };

  const modeConfig = isRemoteBuild
    ? { entry: './src/export-app.tsx', exposes: { './export-app': './src/export-app.tsx' } }
    : { entry: './src/standalone.tsx', exposes: {} };

  const mfPreset = createMFRspackConfig({
    name: opts.mfName,
    exposes: modeConfig.exposes,
    remotes: { dmWebHost: `${HOST_REMOTE_NAME}@${hostRemote}` },
    dts: hostTypesDts,
    port: localMfePort,
    runtimePlugins: [HOST_REMOTE_DEPLOY_SLOT_PLUGIN_PATH],
  });

  const modePlugins = isRemoteBuild
    ? [
        // serve 的产物在内存文件系统里，磁盘产物目录不存在，写 postbuild.js 会 ENOENT；
        // 发布脚本只在构建写盘时随产物交付。
        ...(isServe ? [] : [new CopyPostbuildScriptPlugin(appName)]),
        createRemoteGlobalCssReplacementPlugin(),
        new RemoteCssGuardPlugin(),
      ]
    : [
        new rspack.HtmlRspackPlugin({
          template: './src/index.html',
          templateParameters: { VERSION: htmlVersion, CONFIG_ENV: htmlConfigEnv },
        }),
      ];

  // swc 的 antd 自动样式引入与 React classic runtime 与宿主保持一致；
  // scss 类名前缀取 MF name，避免共享全局 CSS 作用域时同名类互相污染。
  const swcRule = {
    test: /\.(j|t)sx?$/,
    loader: 'builtin:swc-loader',
    options: {
      env: { targets: 'chrome >= 48' },
      jsc: {
        parser: { syntax: 'typescript', tsx: true },
        transform: { react: { runtime: 'classic' } },
      },
      rspackExperiments: {
        import: [{ libraryName: 'antd', libraryDirectory: 'es', style: 'css' }],
      },
    },
    include: path.resolve(cwd, 'src'),
  };
  const scssRule = {
    test: /\.scss$/,
    use: [
      rspack.CssExtractRspackPlugin.loader,
      {
        loader: 'css-loader',
        options: {
          modules: isProduction
            ? { localIdentHashPrefix: `${opts.mfName}-` }
            : { localIdentName: `${opts.mfName}-[path][name]__[local]` },
        },
      },
      { loader: 'builtin:lightningcss-loader', options: { targets: createBaseRspackConfig.CSS_TARGETS } },
      {
        loader: 'sass-loader',
        options: {
          api: 'modern-compiler',
          sassOptions: { silenceDeprecations: ['import', 'global-builtin', 'mixed-decls'] },
        },
      },
    ],
  };

  const config = {
    ...base,
    context: cwd,
    experiments: { ...base.experiments, asyncStartup: true },
    entry: modeConfig.entry,
    output: {
      path: path.resolve(cwd, 'main', 'dist'),
      filename: '[name].[contenthash:8].js',
      chunkFilename: '[name].[contenthash:8].js',
      publicPath: isProduction ? 'PUBLIC_PATH_OVERRIDE/' : 'auto',
      uniqueName: opts.uniqueName,
      clean: true,
    },
    resolve: {
      ...base.resolve,
      alias: { ...base.resolve.alias, '@': path.resolve(cwd, 'src') },
    },
    module: {
      rules: [swcRule, base.module.rules[0], scssRule, ...base.module.rules.slice(1)],
    },
    plugins: [
      ...base.plugins,
      new rspack.DefinePlugin({
        API_ENV: JSON.stringify(process.env.API_ENV || ''),
        CONFIG_ENV: JSON.stringify(htmlConfigEnv),
      }),
      ...modePlugins,
      ...mfPreset.plugins,
    ],
    devServer: {
      ...base.devServer,
      ...mfPreset.devServer,
      ...(localDevHost ? { host: localDevHost } : {}),
      // 子应用本地联调代理只在 serve 写入：build/CI 配置里出现 dev-server 专属字段会误导后续工具。
      // 整体写入而非合并：preset 当前没有 proxy 来源，应用传入的数组就是最终值。
      ...(isServe && opts.devServerProxy ? { proxy: opts.devServerProxy } : {}),
      server: isServe
        ? {
            type: 'https',
            options: {
              key: readDevCert(cwd, localDevHost, 'key'),
              cert: readDevCert(cwd, localDevHost, 'crt'),
            },
          }
        : undefined,
      client: {
        ...base.devServer.client,
        overlay: {
          ...base.devServer.client.overlay,
          // antd 的 ResizeObserver 循环告警会穿透到宿主页面；只关运行时错误，保留 HMR 与编译错误提示
          runtimeErrors: () => false,
        },
      },
    },
  };

  // 宿主不再同域代理 remote 产物；remote + serve 时让 lazy compilation 客户端把
  // active-module 请求发到子应用自己的绝对 origin。middleware 仍监听默认路径，
  // standalone 与 build 不写这个配置。
  if (isServe && isRemoteBuild) {
    config.lazyCompilation = {
      entries: false,
      imports: true,
      serverUrl: `https://${localDevHost}:${localMfePort}`,
    };
  }

  return config;
}

module.exports = {
  BUILD_MODES,
  CONFIG_ENVS,
  HOST_REMOTE_MANIFEST,
  assertConfigEnv,
  shouldIgnoreRemoteGlobalCss,
  createRemoteGlobalCssReplacementPlugin,
  parseLocalDevHosts,
  resolveLocalDevHost,
  resolveLocalHostTypesUrls,
  createSubAppRspackConfig,
};
