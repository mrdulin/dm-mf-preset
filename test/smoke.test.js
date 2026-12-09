const assert = require('assert');
const fs = require('fs');
const Module = require('module');
const os = require('os');
const path = require('path');

const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request === '@module-federation/enhanced/rspack') {
    return {
      ModuleFederationPlugin: class FakePlugin {
        constructor(options) {
          this.options = options;
        }
      },
      createModuleFederationConfig: (config) => config,
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { createMFRspackConfig, DEFAULT_SHARED_VERSIONS, doctor } = require('../src');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-preset-'));
fs.writeFileSync(
  path.join(root, 'package.json'),
  JSON.stringify({
    dependencies: { '@module-federation/enhanced': '2.9.0' },
    scripts: { 'rewrite-env': 'node scripts/postbuild.js' },
  }),
);
fs.mkdirSync(path.join(root, 'src'));
fs.writeFileSync(path.join(root, 'src', 'export-app.tsx'), '');
fs.writeFileSync(
  path.join(root, 'rspack.config.js'),
  [
    "const { ModuleFederationPlugin } = require('@module-federation/enhanced/rspack');",
    'new ModuleFederationPlugin({',
    "  name: 'demo',",
    '  experiments: { asyncStartup: true },',
    '  manifest: true,',
    "  exposes: { './export-app': './src/export-app.tsx' },",
    '  shared: { react: { singleton: true }, "antd/": {} },',
    '  rspackExperiments: { import: [{ libraryName: "antd", libraryDirectory: "es", style: "css" }] },',
    '});',
    'module.exports = { devServer: { allowedHosts: "all", headers: { "Access-Control-Allow-Origin": "*" } } };',
  ].join('\n'),
);

const config = createMFRspackConfig({
  name: 'demo',
  exposes: { './export-app': './src/export-app.tsx' },
  remotes: { provider: 'provider@https://cdn.example.com/mf-manifest.json' },
});
assert.strictEqual(config.plugins.length, 1);
assert.strictEqual(config.devServer.port, 3002);
assert.strictEqual(config.devServer.allowedHosts, 'all');
assert.strictEqual(config.devServer.headers['Access-Control-Allow-Origin'], '*');
const shared = config.plugins[0].options.shared;
assert.strictEqual(shared.lodash.requiredVersion, '4.17.21');
assert.strictEqual(shared['echarts/'].requiredVersion, '5.4.1');
// 源码使用前缀键 antd/es/，绕开自动 import 改写导致的裸键失效
assert.strictEqual(shared['antd/es/'].requiredVersion, '3.25.0');
assert.strictEqual(shared['@dm/dmui-v4'].requiredVersion, '1.4.6');
assert.strictEqual(shared['react-redux'].requiredVersion, '7.2.1');
// styled-components 作为 shared singleton，校验其 requiredVersion
assert.strictEqual(shared['styled-components'].requiredVersion, '5.3.0');
// 显式校验 styled-components 的 singleton 配置
assert.strictEqual(shared['styled-components'].singleton, true);
assert.deepStrictEqual(Object.keys(DEFAULT_SHARED_VERSIONS), [
  'react',
  'react-dom',
  'react-redux',
  'lodash',
  'moment',
  'echarts/',
  'antd/es/',
  '@dm/dmui-v4',
  'styled-components',
]);
for (const name of Object.keys(shared)) {
  assert.strictEqual(shared[name].singleton, true, `${name} should be singleton`);
}

const dtsOptions = {
  generateTypes: false,
  consumeTypes: {
    typesOnBuild: true,
    remoteTypeUrls: { dmWebFederation: { zip: 'https://example.com/@mf-types.zip' } },
  },
};
const pluginOptions = (options) => createMFRspackConfig({ name: 'demo', ...options }).plugins[0].options;
assert.strictEqual(pluginOptions({ dts: dtsOptions }).dts, dtsOptions);
assert.strictEqual(pluginOptions({ dts: true }).dts, true);
assert.strictEqual(pluginOptions({ dts: 'yes' }).dts, false);

const overridden = createMFRspackConfig({
  name: 'demo',
  shared: { lodash: { singleton: true } },
  sharedVersions: { 'echarts/': '5.5.0' },
});
const mergedShared = overridden.plugins[0].options.shared;
assert.strictEqual(mergedShared.lodash.requiredVersion, '4.17.21');
assert.strictEqual(mergedShared.lodash.singleton, true);
assert.strictEqual(mergedShared['echarts/'].requiredVersion, '5.5.0');

const findings = doctor(root);
const errors = findings.filter((finding) => finding.level === 'error');
assert.deepStrictEqual(errors, [], `doctor errors: ${JSON.stringify(errors)}`);
assert.ok(findings.some((finding) => finding.rule === 'CONFIG-PLUGIN' && finding.level === 'error') === false);
assert.ok(findings.some((finding) => finding.rule === 'SHARED-TRANSFORM-IMPORT') === false);

const transformRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-preset-transform-'));
fs.writeFileSync(
  path.join(transformRoot, 'package.json'),
  JSON.stringify({ dependencies: { '@module-federation/enhanced': '2.9.0' }, scripts: { 'rewrite-env': 'node x.js' } }),
);
fs.mkdirSync(path.join(transformRoot, 'src'));
fs.writeFileSync(path.join(transformRoot, 'src', 'export-app.tsx'), '');
fs.writeFileSync(
  path.join(transformRoot, 'rspack.config.js'),
  [
    'new ModuleFederationPlugin({',
    '  experiments: { asyncStartup: true },',
    '  manifest: true,',
    "  exposes: { './export-app': './src/export-app.tsx' },",
    '  shared: { antd: {} },',
    '  rspackExperiments: { import: [{ libraryName: "antd", libraryDirectory: "es", style: "css" }] },',
    '});',
    'module.exports = { devServer: { allowedHosts: "all", headers: { "Access-Control-Allow-Origin": "*" } } };',
  ].join('\n'),
);
assert.ok(doctor(transformRoot).some((finding) => finding.rule === 'SHARED-TRANSFORM-IMPORT'));

const badRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-preset-bad-'));
fs.writeFileSync(path.join(badRoot, 'package.json'), JSON.stringify({ dependencies: {} }));
fs.writeFileSync(
  path.join(badRoot, 'rspack.config.js'),
  [
    'new ModuleFederationPlugin({',
    "  exposes: { 'Button': './src/missing.tsx' },",
    '  shared: { react: {} },',
    '});',
    'module.exports = { externals: { react: "React" }, devServer: {} };',
  ].join('\n'),
);
const badRules = doctor(badRoot).map((finding) => finding.rule);
for (const rule of [
  'CONFIG-PLUGIN',
  'CONFIG-ASYNC-ENTRY',
  'CONFIG-EXPOSES-KEY',
  'CONFIG-EXPOSES-PATH',
  'SHARED-EXTERNALS-CONFLICT',
  'DEV-SERVER-PROXY',
  'POSTBUILD-ENV',
]) {
  assert.ok(badRules.includes(rule), `doctor should report ${rule}`);
}

// --- CLI fixture seam：临时 fixture 应用跑真实 rspack CLI 构建 ---

const cliSeam = require('./helpers/rspack-cli-seam');
const { FORCED_DEV_SERVER } = require('../src');

// fixture 使用与工厂调用一致的一组参数，用于把 CLI 合并后的结果与工厂输出对照
const cliFixture = cliSeam.createFixtureApp({
  'package.json': JSON.stringify({ name: 'fixture-app', version: '1.0.0', private: true }, null, 2),
  'src/index.js': 'export const answer = 42;\nconsole.log(answer);\n',
  'rspack.config.js': [
    `const { createMFRspackConfig } = require('${cliSeam.PRESET_PACKAGE_NAME}');`,
    '',
    '// 工厂输出原样交给 CLI：验证工厂结果与基础配置在 CLI 合并后各自成立',
    'const mf = createMFRspackConfig({',
    "  name: 'fixtureApp',",
    "  exposes: { './answer': './src/index.js' },",
    '  port: 3111,',
    '});',
    '',
    '// dump 用构造名标识插件，而 fixture 刻意不安装任何构建依赖，无法构造 rspack 自带的 DefinePlugin；',
    '// 用同名桩类代表「应用自己也定义常量」这种常见写法，才能验证插件数组只拼接、不去重。',
    'class DefinePlugin {',
    '  constructor(options) {',
    '    this.options = options;',
    '  }',
    '  apply() {}',
    '}',
    '',
    'module.exports = {',
    `  extends: '${cliSeam.PRESET_PACKAGE_NAME}/rspack.base',`,
    '  context: __dirname,',
    "  entry: './src/index.js',",
    '  output: {',
    "    path: require('node:path').join(__dirname, 'dist'),",
    "    filename: '[name].js',",
    "    publicPath: '/',",
    "    uniqueName: 'fixtureApp',",
    '  },',
    '  // 应用自有覆盖：简单值（cache/devtool）、对象局部字段（stats/experiments）、数组追加（plugins/ignoreWarnings）',
    '  cache: false,',
    '  devtool: false,',
    '  experiments: { asyncStartup: true },',
    '  stats: { modules: true },',
    '  ignoreWarnings: [() => false],',
    "  plugins: [new DefinePlugin({ FIXTURE_ENV: JSON.stringify('fixture') }), ...mf.plugins],",
    '  // 应用侧补自己的 devServer 内容：主机、证书读取与本地 proxy 都归应用，',
    '  // overlay 只做局部覆盖；基础配置的 CORS 头、historyApiFallback 在 CLI 深合并后仍然生效',
    '  devServer: {',
    '    ...mf.devServer,',
    '    host: "local.fixture.test",',
    '    server: { type: "https", options: {} },',
    '    proxy: [{ context: ["/local-api"], target: "http://127.0.0.1:18080" }],',
    '    // 只覆盖 overlay 的一个字段：对象递归合并，基础配置关掉的 errors 仍是 false',
    '    client: { overlay: { warnings: true } },',
    '  },',
    '};',
  ].join('\n'),
});

try {
  const buildEnv = { NODE_ENV: 'development' };
  const build = cliSeam.runBuild(cliFixture.dir, { env: buildEnv });
  assert.strictEqual(build.status, 0, `rspack build failed:\n${build.stdout}\n${build.stderr}`);

  for (const asset of ['main.js', 'remoteEntry.js', 'mf-manifest.json']) {
    assert.ok(fs.existsSync(path.join(cliFixture.dir, 'dist', asset)), `build asset missing: ${asset}`);
  }

  const cliConfig = cliSeam.loadCliConfig(cliFixture.dir, { env: buildEnv });
  assert.strictEqual(cliConfig.mode, 'development');
  assert.strictEqual(cliConfig.output.uniqueName, 'fixtureApp');
  assert.strictEqual(cliConfig.output.filename, '[name].js');
  // 基础配置提供的 target 在应用未覆盖时保留
  assert.deepStrictEqual(cliConfig.target, ['web', 'es5']);

  // 简单值覆盖：应用的值出现在 CLI 合并结果中，基础配置的 dev 值被替换
  assert.strictEqual(cliConfig.cache, false);
  assert.strictEqual(cliConfig.devtool, false);

  // 对象字段递归合并：应用只覆盖一个字段，基础配置的其他字段仍在
  assert.strictEqual(cliConfig.stats.modules, true);
  assert.strictEqual(cliConfig.stats.assets, false);
  assert.strictEqual(cliConfig.stats.children, false);
  assert.strictEqual(cliConfig.stats.errorDetails, true);
  assert.strictEqual(cliConfig.experiments.asyncStartup, true);
  assert.strictEqual(cliConfig.experiments.cache, true);

  // 数组按序拼接：基础项在前、应用项在后，且同构造名的插件不被去重
  assert.deepStrictEqual(
    cliConfig.plugins.map((plugin) => plugin.__class),
    ['DefinePlugin', 'CssExtractRspackPlugin', 'ProgressPlugin', 'DefinePlugin', 'ModuleFederationPlugin'],
  );
  const definePluginEntries = cliSeam.findPlugins(cliConfig, 'DefinePlugin');
  assert.strictEqual(definePluginEntries.length, 2, '同名插件不应被去重');
  assert.deepStrictEqual(definePluginEntries[0].options, { 'process.env.NODE_ENV': '"development"' });
  assert.deepStrictEqual(definePluginEntries[1].options, { FIXTURE_ENV: '"fixture"' });

  // 普通数组同样拼接：基础配置的 1 条 + 应用自己的 1 条
  assert.strictEqual(cliConfig.ignoreWarnings.length, 2);

  // MF 工厂生成的插件只注册一次；shared 取值由上面的 DEFAULT_SHARED_VERSIONS 断言负责，
  // 这里只验证工厂输出穿过 CLI 后没有被改写
  const mfPluginEntries = cliSeam.findPlugins(cliConfig, 'ModuleFederationPlugin');
  assert.strictEqual(mfPluginEntries.length, 1, 'ModuleFederationPlugin should be registered exactly once');
  const mfOptions = mfPluginEntries[0].options;
  assert.strictEqual(mfOptions.name, 'fixtureApp');
  assert.deepStrictEqual(Object.keys(mfOptions.shared), Object.keys(DEFAULT_SHARED_VERSIONS));
  for (const name of Object.keys(DEFAULT_SHARED_VERSIONS)) {
    assert.strictEqual(mfOptions.shared[name].requiredVersion, DEFAULT_SHARED_VERSIONS[name], `${name} requiredVersion mismatch`);
    assert.strictEqual(mfOptions.shared[name].singleton, true, `${name} should be singleton`);
  }

  // devServer 三方同时生效：端口与 allowedHosts 来自 MF 工厂（工厂的 headers 与基础配置同源，
  // 断言的是它没被合并改写），基础配置独有的项在应用提供了 devServer 之后仍然保留
  assert.strictEqual(cliConfig.devServer.port, 3111);
  assert.strictEqual(cliConfig.devServer.allowedHosts, FORCED_DEV_SERVER.allowedHosts);
  assert.deepStrictEqual(cliConfig.devServer.headers, FORCED_DEV_SERVER.headers);
  assert.strictEqual(cliConfig.devServer.historyApiFallback, true);
  // 对象递归合并：应用只改 warnings，基础配置关掉的 errors 不被带回
  assert.deepStrictEqual(cliConfig.devServer.client.overlay, { errors: false, warnings: true });
  // 主机与证书读取属于应用身份：应用给了什么就保留什么，基础配置不参与
  assert.strictEqual(cliConfig.devServer.host, 'local.fixture.test');
  assert.deepStrictEqual(cliConfig.devServer.server, { type: 'https', options: {} });
  // 基础配置不贡献任何 proxy 项，应用的代理数组原样保留
  assert.deepStrictEqual(
    cliConfig.devServer.proxy,
    [{ context: ['/local-api'], target: 'http://127.0.0.1:18080' }],
    '基础配置不提供 proxy，应用自己的代理项应原样保留',
  );
} finally {
  cliFixture.cleanup();
}

// --- 基础配置通过 extends 继承（fixture 自身不写这些值） ---

const extendsFixture = cliSeam.createFixtureApp({
  'package.json': JSON.stringify({ name: 'extends-fixture', version: '1.0.0', private: true }, null, 2),
  // 源码读取 NODE_ENV：产物里出现被替换后的值，说明基础配置的 DefinePlugin 真的生效了
  'src/index.js': 'export const answer = 42;\nconsole.log(process.env.NODE_ENV);\n',
  'rspack.base-only.config.js': [
    '// 只声明 extends：静态骨架应当全部来自 preset',
    'module.exports = {',
    `  extends: '${cliSeam.PRESET_PACKAGE_NAME}/rspack.base',`,
    '};',
  ].join('\n'),
});

try {
  const baseOnlyConfigFile = 'rspack.base-only.config.js';
  const env = { NODE_ENV: 'development' };

  // 只声明 extends 的 fixture 能完成真实构建（entry/output 走 rspack 默认值）
  const extendsBuild = cliSeam.runBuild(extendsFixture.dir, { configFile: baseOnlyConfigFile, env });
  assert.strictEqual(
    extendsBuild.status,
    0,
    `extends-only build failed:\n${extendsBuild.stdout}\n${extendsBuild.stderr}`,
  );
  const bundlePath = path.join(extendsFixture.dir, 'dist', 'main.js');
  assert.ok(fs.existsSync(bundlePath), 'extends-only 构建应产出 main.js');
  // NODE_ENV 在产物里被替换成字符串字面量：dev 的 eval-source-map 会把引号转义成 \"
  assert.ok(
    /console\.log\(\\?"development\\?"\)/.test(fs.readFileSync(bundlePath, 'utf8')),
    '产物里应出现被替换后的 NODE_ENV',
  );

  const devConfig = cliSeam.loadCliConfig(extendsFixture.dir, {
    configFile: baseOnlyConfigFile,
    env,
  });
  assert.strictEqual(devConfig.mode, 'development');
  assert.deepStrictEqual(devConfig.target, ['web', 'es5']);
  // dev 环境的 sourcemap 取宿主的 eval-source-map（该行为变更已被接受）
  assert.strictEqual(devConfig.devtool, 'eval-source-map');
  assert.strictEqual(devConfig.cache, true);
  assert.strictEqual(devConfig.experiments.cache, true);
  assert.strictEqual(devConfig.stats.assets, false);
  assert.strictEqual(devConfig.stats.children, false);
  assert.strictEqual(devConfig.stats.modules, false);
  assert.strictEqual(devConfig.stats.errorDetails, true);
  assert.deepStrictEqual(devConfig.resolve.extensions, ['.js', '.ts', '.tsx', '.scss']);
  assert.strictEqual(devConfig.resolve.alias['react/jsx-runtime'], 'react/jsx-runtime.js');
  assert.strictEqual(devConfig.ignoreWarnings.length, 1);

  // devServer 通用项：只提供跨源加载所需的 CORS 头、关闭 overlay 与 historyApiFallback。
  // 键集合必须锁死：主机、端口、证书读取（server）与本地 proxy 都属于应用身份
  assert.deepStrictEqual(
    Object.keys(devConfig.devServer).sort(),
    ['client', 'headers', 'historyApiFallback'],
    '基础配置只应提供 devServer 通用项',
  );
  assert.deepStrictEqual(devConfig.devServer.headers, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': '*',
  });
  assert.deepStrictEqual(devConfig.devServer.client, { overlay: { errors: false, warnings: false } });
  assert.strictEqual(devConfig.devServer.historyApiFallback, true);

  // 通用插件与顺序：DefinePlugin → CssExtractRspackPlugin → ProgressPlugin
  assert.strictEqual(devConfig.plugins.length, 3, '基础配置只注册通用插件');
  assert.deepStrictEqual(
    devConfig.plugins.map((plugin) => plugin.__class),
    ['DefinePlugin', 'CssExtractRspackPlugin', 'ProgressPlugin'],
  );
  assert.deepStrictEqual(devConfig.plugins[0].options, { 'process.env.NODE_ENV': '"development"' });

  // optimization 基线随骨架下发：minimizer 组合 + vendors/styles cacheGroups
  assert.deepStrictEqual(
    devConfig.optimization.minimizer.map((plugin) => plugin.__class),
    ['SwcJsMinimizerRspackPlugin', 'LightningCssMinimizerRspackPlugin'],
  );
  // CSS 兼容目标取子应用基线 48，而不是宿主的 49；errorRecovery 与宿主一致
  assert.deepStrictEqual(devConfig.optimization.minimizer[1].options.minimizerOptions, {
    targets: 'chrome >= 48',
    errorRecovery: false,
  });
  assert.strictEqual(devConfig.optimization.splitChunks.chunks, 'all');
  assert.deepStrictEqual(Object.keys(devConfig.optimization.splitChunks.cacheGroups), ['vendors', 'styles']);
  assert.strictEqual(devConfig.optimization.splitChunks.cacheGroups.vendors.name, 'vendors');
  assert.strictEqual(devConfig.optimization.splitChunks.cacheGroups.styles.name, 'styles');
  assert.strictEqual(devConfig.optimization.splitChunks.cacheGroups.styles.enforce, true);
  // 宿主身份判断不进骨架：chunk 过滤若带函数，dump 会把它序列化成 [function]；入口名也可能被写进判据
  const serializedOptimization = JSON.stringify(devConfig.optimization);
  assert.ok(!serializedOptimization.includes('[function]'), 'optimization 不应包含函数判据');
  assert.ok(!serializedOptimization.includes('websocketService'), 'optimization 不应含宿主 SharedWorker 入口名');
  assert.ok(!('chunks' in devConfig.optimization.splitChunks.cacheGroups.vendors), 'vendors 应复用顶层 chunks');
  assert.ok(!('chunks' in devConfig.optimization.splitChunks.cacheGroups.styles), 'styles 应复用顶层 chunks');
  // 两个分组的 test 都命中 node_modules 的 CSS，vendors 靠默认 priority（高于 styles 的 -10）胜出
  assert.ok(!('priority' in devConfig.optimization.splitChunks.cacheGroups.vendors), 'vendors 应保持默认 priority');
  assert.strictEqual(devConfig.optimization.splitChunks.cacheGroups.styles.priority, -10);

  // 反向断言：基础配置不含宿主定制，也不含诊断/增强插件
  assert.ok(!('extends' in devConfig), 'extends 不应出现在 CLI 合并结果里');
  assert.deepStrictEqual(devConfig.output, {}, '基础配置不应提供 output');
  assert.ok(!('entry' in devConfig), '基础配置不应提供 entry');
  for (const className of [
    'ReactRefreshPlugin',
    'RetryChunkLoadPlugin',
    'RsdoctorRspackPlugin',
    'TsCheckerRspackPlugin',
    'CodeInspectorPlugin',
    'CopyRspackPlugin',
    'HtmlRspackPlugin',
    'ModuleFederationPlugin',
  ]) {
    assert.deepStrictEqual(cliSeam.findPlugins(devConfig, className), [], `基础配置不应含 ${className}`);
  }

  // 生产环境沿用宿主的 devtool=false，mode 随 NODE_ENV 切换
  const prodConfig = cliSeam.loadCliConfig(extendsFixture.dir, {
    configFile: baseOnlyConfigFile,
    env: { NODE_ENV: 'production' },
  });
  assert.strictEqual(prodConfig.mode, 'production');
  assert.strictEqual(prodConfig.devtool, false);
  assert.deepStrictEqual(prodConfig.plugins[0].options, { 'process.env.NODE_ENV': '"production"' });
} finally {
  extendsFixture.cleanup();
}

// --- optimization 基线在真实产物上的表现：压缩与 chunk 划分，且可被简单值关闭 ---

// vendors cacheGroup 没有 enforce，受 splitChunks 默认 minSize（20KB）约束；
// 这里用重复声明把 node_modules 的 CSS 撑到 minSize 之上，才有独立的 vendors chunk 可断言。
const vendorCss = Array.from({ length: 2000 }, (_, index) => `.vendor-${index} { color: blue; }`).join('\n');

// 两份 fixture 配置只差 optimization 一行，其余骨架共用
const optimizationFixtureConfig = (comment, optimizationLines = []) =>
  [
    comment,
    'module.exports = {',
    `  extends: '${cliSeam.PRESET_PACKAGE_NAME}/rspack.base',`,
    '  context: __dirname,',
    "  entry: './src/index.js',",
    '  output: {',
    "    path: require('node:path').join(__dirname, 'dist'),",
    "    filename: '[name].js',",
    "    publicPath: '/',",
    "    uniqueName: 'optimizationFixture',",
    '  },',
    // .css 的静态链由基础配置提供，fixture 不再自带 .css 规则：extends 的规则数组只拼接不去重，
    // 两处都声明会让同一个文件被两条规则命中（这里的断言对象只是 optimization）。
    ...optimizationLines,
    '};',
  ].join('\n');

const optimizationFixture = cliSeam.createFixtureApp({
  'package.json': JSON.stringify({ name: 'optimization-fixture', version: '1.0.0', private: true }, null, 2),
  'src/index.js': [
    "import './app.css';",
    "import 'fake-pkg/styles.css';",
    "import { computeSomethingWithLongName } from './lib';",
    'console.log(computeSomethingWithLongName(1));',
  ].join('\n'),
  // 注释与长变量名用于判断 JS 是否被压缩：压缩后两者都不该留在产物里
  'src/lib.js': [
    '// PRESET_MINIFY_COMMENT',
    'export function computeSomethingWithLongName(value) {',
    '  const intermediateVariable = value * 2;',
    '  return intermediateVariable + 1;',
    '}',
  ].join('\n'),
  // #ff0000 用于判断 CSS 是否被压缩：压缩后会被 lightningcss 改写成更短的颜色字面量
  'src/app.css': '.app { color: #ff0000; }\n',
  'node_modules/fake-pkg/package.json': JSON.stringify({ name: 'fake-pkg', version: '1.0.0', main: 'index.js' }),
  'node_modules/fake-pkg/index.js': 'module.exports = 1;\n',
  'node_modules/fake-pkg/styles.css': `${vendorCss}\n`,
  'rspack.config.js': optimizationFixtureConfig('// 继承 optimization 基线：不写任何 optimization'),
  'rspack.no-optimization.config.js': optimizationFixtureConfig(
    '// 关闭基线只允许简单值；同时故意写空的 minimizer 数组，锁住「数组只拼接、删不掉基础项」的契约',
    ['  optimization: { minimize: false, splitChunks: false, minimizer: [] },'],
  ),
});

const optimizationDist = path.join(optimizationFixture.dir, 'dist');

try {
  const prodEnv = { NODE_ENV: 'production' };
  const build = cliSeam.runBuild(optimizationFixture.dir, { env: prodEnv });
  assert.strictEqual(build.status, 0, `optimization fixture build failed:\n${build.stdout}\n${build.stderr}`);

  // chunk 划分：CSS 走基础配置的静态链（css-loader + CssExtract）后是 css/mini-extract 模块，
  // rspack 不为这类模块计体积，没有 enforce 的 vendors 分组被 minSize 挡掉，styles 的 enforce
  // 把应用样式与 node_modules 样式一起拆进 styles chunk（宿主配置的同一分组行为一致）。
  assert.ok(!fs.existsSync(path.join(optimizationDist, 'main.css')), '拆分生效时入口不应再产出 main.css');
  assert.ok(!fs.existsSync(path.join(optimizationDist, 'vendors.css')), 'minSize 会挡住没有 enforce 的 vendors 分组');
  const stylesCss = fs.readFileSync(path.join(optimizationDist, 'styles.css'), 'utf8');
  assert.ok(stylesCss.includes('.app'), 'styles.css 应包含应用样式');
  assert.ok(stylesCss.includes('.vendor-0'), 'styles.css 应包含 node_modules 的样式');
  // 压缩标记用格式化空白而不是颜色字面量：static 链上的 lightningcss-loader 会把 #ff0000
  // 规范成 red（与 minimize 无关），只有 minimizer 才会去掉选择器与声明之间的空白。
  assert.ok(stylesCss.includes('.app{'), 'CSS 应被压缩：选择器与声明之间不留空白');

  // 代码压缩：注释被删除、局部变量名被混淆
  const minifiedJs = fs.readFileSync(path.join(optimizationDist, 'main.js'), 'utf8');
  assert.ok(!minifiedJs.includes('PRESET_MINIFY_COMMENT'), 'JS 应被压缩：注释被删除');
  assert.ok(!minifiedJs.includes('intermediateVariable'), 'JS 应被压缩：局部变量名被混淆');

  const noOptimizationConfigFile = 'rspack.no-optimization.config.js';
  const noOptimizationConfig = cliSeam.loadCliConfig(optimizationFixture.dir, {
    configFile: noOptimizationConfigFile,
    env: prodEnv,
  });
  // 简单值覆盖在 CLI 合并结果里生效
  assert.strictEqual(noOptimizationConfig.optimization.minimize, false);
  assert.strictEqual(noOptimizationConfig.optimization.splitChunks, false);
  // 数组只拼接不去重：应用写空的 minimizer 数组也删不掉基础项，只能靠 minimize:false 停用
  assert.deepStrictEqual(
    noOptimizationConfig.optimization.minimizer.map((plugin) => plugin.__class),
    ['SwcJsMinimizerRspackPlugin', 'LightningCssMinimizerRspackPlugin'],
  );

  // 关掉基线后重建：产物不再有分组 chunk，也不再被压缩
  fs.rmSync(optimizationDist, { recursive: true, force: true });
  const noOptimizationBuild = cliSeam.runBuild(optimizationFixture.dir, {
    configFile: noOptimizationConfigFile,
    env: prodEnv,
  });
  assert.strictEqual(
    noOptimizationBuild.status,
    0,
    `no-optimization fixture build failed:\n${noOptimizationBuild.stdout}\n${noOptimizationBuild.stderr}`,
  );
  assert.ok(!fs.existsSync(path.join(optimizationDist, 'styles.css')), '关闭 splitChunks 后不应再有 styles 分组产物');
  assert.ok(!fs.existsSync(path.join(optimizationDist, 'vendors.css')), '关闭 splitChunks 后不应再有 vendors 分组产物');
  const mergedCss = fs.readFileSync(path.join(optimizationDist, 'main.css'), 'utf8');
  assert.ok(mergedCss.includes('.app {'), '关闭 minimize 后 CSS 应保留格式化空白');
  // lightningcss-loader 会把重复声明合并成选择器列表，只断言内容回到入口 chunk
  assert.ok(mergedCss.includes('.vendor-0'), '关闭 splitChunks 后 node_modules 样式应并回入口 chunk');
  const rawJs = fs.readFileSync(path.join(optimizationDist, 'main.js'), 'utf8');
  assert.ok(rawJs.includes('PRESET_MINIFY_COMMENT'), '关闭 minimize 后 JS 注释应保留');
  assert.ok(rawJs.includes('intermediateVariable'), '关闭 minimize 后 JS 变量名不应被混淆');
} finally {
  optimizationFixture.cleanup();
}

// --- CSS 静态链与 preset 自持 loader（fixture 未安装任何构建依赖） ---

// 把 dump 里的正则还原成可用于匹配文件名的 RegExp；rules[].test 被序列化成 { __regexp: '/\\.css$/' }
function ruleMatches(rule, filename) {
  const serialized = rule.test;
  if (!serialized || typeof serialized.__regexp !== 'string') return false;
  const text = serialized.__regexp;
  const end = text.lastIndexOf('/');
  return new RegExp(text.slice(1, end), text.slice(end + 1)).test(filename);
}

// 覆盖同一文件的规则数：swc/scss 规则属于参数化差异，只能有应用提供的那一条，
// 基础配置再带一份同类规则会让同一文件被两条规则命中。
function countMatchingRules(rules, filename) {
  return rules.filter((rule) => ruleMatches(rule, filename)).length;
}

function findCssRule(cliConfig) {
  const rules = cliConfig.module.rules.filter((rule) => ruleMatches(rule, 'app.css'));
  assert.strictEqual(rules.length, 1, '断言 CSS 链前先确认每个文件只有一条命中规则');
  return rules[0];
}

// lightningcss-loader 的构造参数以 loader 字符串区分，dump 后是 { loader, options }
function findUseEntry(cssRule, loaderName) {
  return cssRule.use.find((entry) => {
    const loader = typeof entry === 'string' ? entry : entry.loader;
    return typeof loader === 'string' && loader.includes(loaderName);
  });
}

const presetPackage = require('../package.json');

// 自持依赖：应用侧不再安装这些构建包，因此它们必须出现在 preset 自己的 dependencies 里
for (const name of ['css-loader', 'postcss', 'postcss-loader', 'sass-loader', 'sass-embedded']) {
  assert.ok(presetPackage.dependencies[name], `preset 应自持 ${name}`);
}
// @rspack/core 仍是 peer：构建核心必须与应用单实例，最低版本由 asyncStartup 与 extends 能力决定
assert.strictEqual(presetPackage.peerDependencies['@rspack/core'], '>=1.7.4');
assert.ok(!presetPackage.dependencies['@rspack/core'], '@rspack/core 不应成为 preset 的 dependencies');

const cssFixtureConfig = (header, extraLines = []) =>
  [
    header,
    'module.exports = {',
    `  extends: '${cliSeam.PRESET_PACKAGE_NAME}/rspack.base',`,
    '  context: __dirname,',
    "  entry: './src/index.js',",
    '  output: {',
    "    path: require('node:path').join(__dirname, 'dist'),",
    "    filename: '[name].js',",
    "    uniqueName: 'cssFixture',",
    '  },',
    '  // 参数化规则留在应用：swc 与 scss 各一条；loader 名从 preset 的依赖解析，应用不安装它们',
    '  module: { rules: [',
    '    { test: /\\.(j|t)sx?$/, loader: "builtin:swc-loader", options: { env: { targets: "chrome >= 48" } } },',
    '    { test: /\\.scss$/, use: ["css-loader", { loader: "sass-loader", options: { api: "modern-compiler" } }] },',
    '  ] },',
    ...extraLines,
    '};',
  ].join('\n');

const cssFixture = cliSeam.createFixtureApp({
  'package.json': JSON.stringify({ name: 'css-fixture', version: '1.0.0', private: true }, null, 2),
  'src/index.js': [
    "import './app.css';",
    "import './app.scss';",
    "import fontUrl from './font.woff2';",
    "import imageUrl from './logo.svg';",
    "import { typedValue } from './typed';",
    'console.log(fontUrl, imageUrl, typedValue);',
  ].join('\n'),
  // user-select 用于观察静态链是否按目标加前缀；#ff0000 用于观察压缩
  'src/app.css': '.app { color: #ff0000; user-select: none; }\n',
  'src/app.scss': '$color: blue;\n.scss { color: $color; }\n',
  'src/typed.tsx': 'export const typedValue: number = 42;\n',
  'src/font.woff2': 'fake-font-bytes',
  // 超过 dataUrlCondition 的 8KB，才会落成独立文件
  'src/logo.svg': `<svg xmlns="http://www.w3.org/2000/svg">${'x'.repeat(9000)}</svg>`,
  'rspack.config.js': cssFixtureConfig('// 默认配置：只声明 extends 与应用自己的参数化规则'),
  'rspack.css-target.config.js': cssFixtureConfig(
    // 应用在自己的配置顶部改写环境变量即可覆盖静态 CSS 兼容目标：
    // CLI 先执行应用配置，再加载被继承的基础配置
    "process.env.MF_CSS_TARGETS = 'chrome >= 60';",
  ),
});

try {
  const buildEnv = { NODE_ENV: 'production' };
  // fixture 里只有 preset 的 junction：应用侧确实没有安装任何构建依赖
  const fixtureNodeModules = path.join(cssFixture.dir, 'node_modules');
  assert.deepStrictEqual(
    fs.readdirSync(fixtureNodeModules).sort(),
    ['@d-matrix'],
    'fixture 只能有 preset 的链接，不能有构建依赖',
  );
  assert.ok(!fs.existsSync(path.join(fixtureNodeModules, 'sass-embedded')), 'fixture 不应安装 sass-embedded');

  const build = cliSeam.runBuild(cssFixture.dir, { env: buildEnv });
  assert.strictEqual(build.status, 0, `css fixture build failed:\n${build.stdout}\n${build.stderr}`);

  const dist = path.join(cssFixture.dir, 'dist');
  const distFiles = fs.readdirSync(dist);
  assert.ok(distFiles.includes('main.js'), 'CSS fixture 应产出 main.js');
  // asset 规则来自基础配置：图片走 asset（超过 8KB 落文件），字体走 asset/resource
  assert.ok(distFiles.includes('images'), '基础配置的 asset 规则应产出 images 目录');
  assert.ok(distFiles.includes('fonts'), '基础配置的 asset/resource 规则应产出 fonts 目录');

  const readDist = (predicate) =>
    distFiles
      .filter((file) => predicate(file))
      .map((file) => fs.readFileSync(path.join(dist, file), 'utf8'))
      .join('\n');
  const cssOutput = readDist((file) => file.endsWith('.css'));
  // 静态链的目标生效：lightningcss 按 chrome 48 加 -webkit- 前缀，并把颜色规范化成 red
  assert.ok(cssOutput.includes('.app'), '静态 CSS 链应产出应用样式');
  assert.ok(cssOutput.includes('-webkit-user-select'), '静态 CSS 链应按目标加前缀');
  assert.ok(!cssOutput.includes('#ff0000'), '静态 CSS 链应被 lightningcss 处理（颜色被规范化）');
  // scss 由应用规则编译：规则里只写裸名 'css-loader' / 'sass-loader'，两个 loader 与 sass-embedded
  // 都只在 preset 的依赖里，能编译出来就说明基础配置的 loader 解析生效（不锁具体的解析机制）
  assert.ok(readDist((file) => /\.(js|css)$/.test(file)).includes('.scss'), 'scss 应被应用规则编译进产物');

  const cssConfig = cliSeam.loadCliConfig(cssFixture.dir, { env: buildEnv });
  const cssRule = findCssRule(cssConfig);
  // loader 解析结果：绝对路径指向 preset 自己的依赖，而不是 fixture（fixture 里也没有）
  const cssLoaderEntry = findUseEntry(cssRule, 'css-loader');
  const postcssLoaderEntry = findUseEntry(cssRule, 'postcss-loader');
  for (const [name, entry] of [
    ['css-loader', cssLoaderEntry],
    ['postcss-loader', postcssLoaderEntry],
  ]) {
    const loaderPath = typeof entry === 'string' ? entry : entry && entry.loader;
    assert.ok(loaderPath, `CSS 链应包含 ${name}`);
    assert.ok(path.isAbsolute(loaderPath), `${name} 应由 preset 解析成绝对路径`);
    assert.ok(fs.existsSync(loaderPath), `${name} 的解析结果应真实存在`);
    assert.ok(!loaderPath.startsWith(cssFixture.dir), `${name} 不应从 fixture 解析`);
  }
  // 静态链的默认 CSS 目标
  const lightningEntry = findUseEntry(cssRule, 'lightningcss');
  assert.deepStrictEqual(lightningEntry.options, { targets: 'chrome >= 48' });
  // postcss 配置路径属于参数化差异：基础链不传 config，交给 postcss-load-config 自动发现
  assert.strictEqual(
    typeof postcssLoaderEntry === 'string' ? undefined : postcssLoaderEntry.options,
    undefined,
    '基础链不应固定 postcss 配置路径',
  );

  // 基础配置的 asset 规则
  const assetRules = cssConfig.module.rules.filter((rule) => rule.type === 'asset' || rule.type === 'asset/resource');
  assert.deepStrictEqual(
    assetRules.map((rule) => rule.type),
    ['asset', 'asset/resource', 'asset/resource'],
  );
  assert.deepStrictEqual(
    assetRules.map((rule) => rule.generator && rule.generator.filename),
    ['images/[name].[hash:8][ext]', 'fonts/[hash][ext][query]', 'wasm/[name].[hash:8][ext]'],
  );

  // 参数化规则只由应用提供：每个文件只有一条命中规则
  assert.strictEqual(countMatchingRules(cssConfig.module.rules, 'app.css'), 1, '.css 只应命中基础链一条');
  assert.strictEqual(countMatchingRules(cssConfig.module.rules, 'app.scss'), 1, '.scss 只应命中应用规则一条');
  assert.strictEqual(countMatchingRules(cssConfig.module.rules, 'typed.tsx'), 1, '.tsx 只应命中应用规则一条');

  // 应用覆盖静态 CSS 兼容目标：链与 minimizer 共用同一个目标值。
  // 除了配置层面，还要在产物上验证目标真的变了：user-select 在 chrome 54 起不再需要 -webkit- 前缀，
  // 目标抬到 60 后产物里不应再出现前缀（默认 48 的产物上面已断言带前缀）。
  const cssTargetConfigFile = 'rspack.css-target.config.js';
  fs.rmSync(dist, { recursive: true, force: true });
  const overriddenBuild = cliSeam.runBuild(cssFixture.dir, { configFile: cssTargetConfigFile, env: buildEnv });
  assert.strictEqual(
    overriddenBuild.status,
    0,
    `css-target fixture build failed:\n${overriddenBuild.stdout}\n${overriddenBuild.stderr}`,
  );
  const overriddenCss = fs
    .readdirSync(dist)
    .filter((file) => file.endsWith('.css'))
    .map((file) => fs.readFileSync(path.join(dist, file), 'utf8'))
    .join('\n');
  assert.ok(overriddenCss.includes('user-select:none'), '覆盖目标后仍应保留 user-select 声明');
  assert.ok(!overriddenCss.includes('-webkit-user-select'), '覆盖目标后不应再按旧目标加前缀');

  const cssTargetConfig = cliSeam.loadCliConfig(cssFixture.dir, { configFile: cssTargetConfigFile, env: buildEnv });
  const overriddenCssRule = findCssRule(cssTargetConfig);
  assert.deepStrictEqual(findUseEntry(overriddenCssRule, 'lightningcss').options, { targets: 'chrome >= 60' });
  assert.strictEqual(cssTargetConfig.optimization.minimizer[1].options.minimizerOptions.targets, 'chrome >= 60');
} finally {
  cssFixture.cleanup();
}

// --- 新项目模板：生成后只靠 extends 继承骨架即可完成 CLI build ---

const templateSource = fs.readFileSync(path.join(__dirname, '..', 'templates', 'rspack.config.js'), 'utf8');

const templateFixture = cliSeam.createFixtureApp(
  {
    'package.json': JSON.stringify(
      {
        name: 'template-fixture',
        version: '0.1.0',
        private: true,
        // 生成的项目只声明 preset：MF 插件与 CSS loader 都由 preset 自持
        dependencies: { '@d-matrix/mf-preset': require('../package.json').version },
      },
      null,
      2,
    ),
    // 模拟脚手架生成：只替换模板里的容器名占位符，其余内容保持原样
    'rspack.config.js': templateSource.replace(/mfeReplaceMe/g, 'mfeTemplateFixture'),
    'src/index.tsx': "import './app.scss';\nimport { exportedValue } from './export-app';\nconsole.log(exportedValue);\n",
    'src/export-app.tsx': 'export const exportedValue: number = 42;\n',
    'src/app.scss': '.template-app { color: #ff0000; user-select: none; }\n',
  },
  // 生成的项目自己安装 peer 的构建核心：模板配置用它取 CssExtract 的 loader
  { linkPackages: ['@rspack/core'] },
);

try {
  const templateEnv = { NODE_ENV: 'production' };
  const templateBuild = cliSeam.runBuild(templateFixture.dir, { env: templateEnv });
  assert.strictEqual(
    templateBuild.status,
    0,
    `template fixture build failed:\n${templateBuild.stdout}\n${templateBuild.stderr}`,
  );

  const templateDist = path.join(templateFixture.dir, 'main', 'dist');
  const templateAssets = fs.readdirSync(templateDist);
  // 入口文件名带 contenthash，按产物形态断言而不是固定文件名
  assert.ok(
    templateAssets.some((file) => /^main\.[a-f0-9]{8}\.js$/.test(file)),
    `模板构建应产出带 hash 的入口文件：${templateAssets.join(', ')}`,
  );
  for (const asset of ['remoteEntry.js', 'mf-manifest.json']) {
    assert.ok(fs.existsSync(path.join(templateDist, asset)), `模板构建产物缺失：${asset}`);
  }
  // scss 规则由应用提供、loader 由 preset 解析；类名前缀出现在产物里，证明 css-loader modules 真的跑过
  const templateCss = fs
    .readdirSync(templateDist)
    .filter((file) => file.endsWith('.css'))
    .map((file) => fs.readFileSync(path.join(templateDist, file), 'utf8'))
    .join('\n');
  assert.ok(templateCss.includes('mfeTemplateFixture'), '模板的 scss 规则应使用自己的 CSS Module 前缀');

  const templateConfig = cliSeam.loadCliConfig(templateFixture.dir, { env: templateEnv });
  // 骨架来自 extends：模板本身不写 mode/target/optimization，合并结果里应当齐全
  assert.strictEqual(templateConfig.mode, 'production');
  assert.deepStrictEqual(templateConfig.target, ['web', 'es5']);
  assert.deepStrictEqual(
    templateConfig.optimization.minimizer.map((plugin) => plugin.__class),
    ['SwcJsMinimizerRspackPlugin', 'LightningCssMinimizerRspackPlugin'],
  );
  assert.strictEqual(templateConfig.output.uniqueName, 'mfeTemplateFixture');
  assert.strictEqual(templateConfig.devServer.port, 3002);
  // 参数化规则只由模板提供：同一文件不会被基础规则与自有规则同时命中
  assert.strictEqual(countMatchingRules(templateConfig.module.rules, 'app.scss'), 1, '.scss 只应命中模板规则一条');
  assert.strictEqual(countMatchingRules(templateConfig.module.rules, 'index.tsx'), 1, '.tsx 只应命中模板规则一条');
  // scss 链的兼容目标由模板自己的 lightningcss 规则给出（压缩阶段也会按同一目标加前缀，
  // 所以在产物上看不出这条规则是否存在，只能在合并后的配置上断言）
  const templateScssRule = templateConfig.module.rules.find((rule) => ruleMatches(rule, 'app.scss'));
  const templateLightning = findUseEntry(templateScssRule, 'lightningcss');
  assert.ok(templateLightning, '模板的 scss 链应包含 lightningcss-loader');
  assert.deepStrictEqual(templateLightning.options, { targets: 'chrome >= 48' });
  // MF 插件由现有工厂给出且只注册一次
  assert.strictEqual(cliSeam.findPlugins(templateConfig, 'ModuleFederationPlugin').length, 1);

  // 生成的项目里没有 @module-federation/enhanced：插件由 preset 自持，doctor 不应再要求应用安装
  const templateErrors = doctor(templateFixture.dir).filter((finding) => finding.level === 'error');
  assert.deepStrictEqual(templateErrors, [], `模板项目的 doctor 错误：${JSON.stringify(templateErrors)}`);
} finally {
  templateFixture.cleanup();
}

// --- 0.4.0 发布就绪：发布定位与依赖/peer 声明 ---

const releaseManifest = require('../package.json');
// 只锁「不低于 0.4.0」，不锁精确版本：后续 patch/minor 发布不应让 npm test 变成发布阻塞点
const [releaseMajor, releaseMinor] = releaseManifest.version.split('.').map(Number);
assert.ok(
  releaseMajor > 0 || releaseMinor >= 4,
  `preset 版本应不低于 0.4.0，实际 ${releaseManifest.version}`,
);
// 发布定位：npmjs 私有包需要付费方案（实测 402），且内网镜像只拉公共包，
// 因此以 public access 发布，「内部使用」靠约定；changesets 的发布声明与之一致
assert.strictEqual(releaseManifest.publishConfig.access, 'public', 'preset 应以 public access 发布');
assert.strictEqual(require('../.changeset/config.json').access, 'public');
// 依赖归属：工厂实际 import 的 MF 插件由 preset 自持，应用只用 peer 的构建核心
assert.ok(releaseManifest.dependencies['@module-federation/enhanced'], 'preset 应自持 MF 插件包');
assert.ok(
  !(releaseManifest.peerDependencies || {})['@module-federation/enhanced'],
  'MF 插件由 preset 自持后不应再要求应用安装',
);
assert.strictEqual(releaseManifest.peerDependencies['@rspack/core'], '>=1.7.4');
// 发布入口沿用既有凭证注入：dotenv 加载 .env → 校验 token → changeset publish
assert.strictEqual(
  releaseManifest.scripts.release,
  'dotenv -e .env -- node scripts/check-token.js && dotenv -e .env -- changeset publish',
  '发布入口不应改变既有凭证注入约定',
);

console.log(`smoke passed: ${findings.length} findings (${errors.length} errors), ${badRules.length} negative findings`);
