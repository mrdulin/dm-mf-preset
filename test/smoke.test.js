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
    '// 工厂输出原样交给 CLI：本 slice 验证 CLI 不改写工厂结果，extends 继承由后续 slice 接入',
    'const mf = createMFRspackConfig({',
    "  name: 'fixtureApp',",
    "  exposes: { './answer': './src/index.js' },",
    '  port: 3111,',
    '});',
    '',
    'module.exports = {',
    "  mode: 'development',",
    '  context: __dirname,',
    "  entry: './src/index.js',",
    "  target: 'web',",
    '  output: {',
    "    path: require('node:path').join(__dirname, 'dist'),",
    "    filename: '[name].js',",
    "    publicPath: '/',",
    "    uniqueName: 'fixtureApp',",
    '  },',
    '  plugins: mf.plugins,',
    '  devServer: mf.devServer,',
    '};',
  ].join('\n'),
});

try {
  const build = cliSeam.runBuild(cliFixture.dir);
  assert.strictEqual(build.status, 0, `rspack build failed:\n${build.stdout}\n${build.stderr}`);

  for (const asset of ['main.js', 'remoteEntry.js', 'mf-manifest.json']) {
    assert.ok(fs.existsSync(path.join(cliFixture.dir, 'dist', asset)), `build asset missing: ${asset}`);
  }

  const cliConfig = cliSeam.loadCliConfig(cliFixture.dir);
  assert.strictEqual(cliConfig.mode, 'development');
  assert.strictEqual(cliConfig.output.uniqueName, 'fixtureApp');
  assert.strictEqual(cliConfig.output.filename, '[name].js');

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

console.log(`smoke passed: ${findings.length} findings (${errors.length} errors), ${badRules.length} negative findings`);
