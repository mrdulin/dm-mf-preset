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

console.log(`smoke passed: ${findings.length} findings (${errors.length} errors), ${badRules.length} negative findings`);
