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
    '  devServer: mf.devServer,',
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

  // MF 工厂的 devServer 值同样穿过 CLI 合并保留下来
  assert.strictEqual(cliConfig.devServer.port, 3111);
  assert.strictEqual(cliConfig.devServer.allowedHosts, FORCED_DEV_SERVER.allowedHosts);
  assert.deepStrictEqual(cliConfig.devServer.headers, FORCED_DEV_SERVER.headers);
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
  assert.ok(!('devServer' in devConfig), '基础配置不应提供 devServer');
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
    // CSS 静态链由后续 slice 提供；这里用 rspack 原生 CSS 模块类型把样式接进构建，不依赖 loader
    "  module: { rules: [{ test: /\\.css$/, type: 'css' }] },",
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

  // chunk 划分：node_modules 的 CSS 进 vendors，应用 CSS 进 styles，都不并回入口
  assert.ok(!fs.existsSync(path.join(optimizationDist, 'main.css')), '拆分生效时入口不应再产出 main.css');
  const stylesCss = fs.readFileSync(path.join(optimizationDist, 'styles.css'), 'utf8');
  const vendorsCss = fs.readFileSync(path.join(optimizationDist, 'vendors.css'), 'utf8');
  assert.ok(stylesCss.includes('.app'), 'styles.css 应包含应用样式');
  assert.ok(vendorsCss.includes('.vendor-0'), 'vendors.css 应包含 node_modules 的样式');
  assert.ok(!stylesCss.includes('#ff0000'), 'CSS 应被压缩：颜色字面量被改写成更短形式');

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
  assert.ok(mergedCss.includes('#ff0000'), '关闭 minimize 后 CSS 不应被压缩');
  const rawJs = fs.readFileSync(path.join(optimizationDist, 'main.js'), 'utf8');
  assert.ok(rawJs.includes('PRESET_MINIFY_COMMENT'), '关闭 minimize 后 JS 注释应保留');
  assert.ok(rawJs.includes('intermediateVariable'), '关闭 minimize 后 JS 变量名不应被混淆');
} finally {
  optimizationFixture.cleanup();
}

console.log(`smoke passed: ${findings.length} findings (${errors.length} errors), ${badRules.length} negative findings`);
