const assert = require('assert');
const fs = require('fs');
const Module = require('module');
const os = require('os');
const path = require('path');

// MF 插件在 smoke 测试里打桩，只验证工厂产出的配置对象；
// 真实 CLI 构建、子应用完整工厂与发布脚本由 test/subapp-config.test.js 覆盖。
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
// requiredVersion 用 ^ 兼容范围：补丁/小版本升级不会静默破坏 singleton 共享
assert.strictEqual(shared.lodash.requiredVersion, '^4.17.21');
assert.strictEqual(shared['echarts/'].requiredVersion, '^5.4.1');
// 源码使用前缀键 antd/es/，绕开自动 import 改写导致的裸键失效
assert.strictEqual(shared['antd/es/'].requiredVersion, '^3.25.0');
assert.strictEqual(shared['@dm/dmui-v4'].requiredVersion, '^1.4.6');
assert.strictEqual(shared['react-redux'].requiredVersion, '^7.2.1');
// 裸 echarts 覆盖 echarts-for-react 全量入口的 import；前缀键继续覆盖 echarts/core 等深路径
assert.strictEqual(shared.echarts.requiredVersion, '^5.4.1');
assert.strictEqual(shared['echarts-for-react'].requiredVersion, '^3.0.2');
// dmui-v4 用的 antd 4 locale 与 icons 由三方共用同一实例
assert.strictEqual(shared['antdV4/'].requiredVersion, '^4.24.16');
assert.strictEqual(shared['@d-matrix/icons-react'].requiredVersion, '^0.100.0');
// styled-components 作为 shared singleton，校验其 requiredVersion
assert.strictEqual(shared['styled-components'].requiredVersion, '^5.3.0');
// 显式校验 styled-components 的 singleton 配置
assert.strictEqual(shared['styled-components'].singleton, true);
// react-dnd / html5 backend 持有模块级与 window 级单例状态，必须共享同一实例
assert.strictEqual(shared['react-dnd'].requiredVersion, '^16.0.1');
assert.strictEqual(shared['react-dnd'].singleton, true);
assert.strictEqual(shared['react-dnd-html5-backend'].requiredVersion, '^16.0.1');
assert.strictEqual(shared['react-dnd-html5-backend'].singleton, true);
// react-contexify 的菜单注册表是模块级单例，宿主主 runtime 与容器 runtime 各持一份时右键菜单静默失效
assert.strictEqual(shared['react-contexify'].requiredVersion, '^6.0.0');
assert.strictEqual(shared['react-contexify'].singleton, true);
assert.deepStrictEqual(Object.keys(DEFAULT_SHARED_VERSIONS), [
  'react',
  'react-dom',
  'react-redux',
  'lodash',
  'moment',
  'echarts',
  'echarts/',
  'echarts-for-react',
  'antd/es/',
  'antdV4/',
  '@dm/dmui-v4',
  '@d-matrix/icons-react',
  'styled-components',
  'react-dnd',
  'react-dnd-html5-backend',
  'react-contexify',
]);
// 基线本身直接以 ^ 范围字面量声明，不再由生成函数补前缀
assert.strictEqual(DEFAULT_SHARED_VERSIONS.react, '^16.14.0');
assert.strictEqual(DEFAULT_SHARED_VERSIONS['echarts/'], '^5.4.1');
assert.strictEqual(DEFAULT_SHARED_VERSIONS['styled-components'], '^5.3.0');
assert.strictEqual(DEFAULT_SHARED_VERSIONS['react-dnd'], '^16.0.1');
assert.strictEqual(DEFAULT_SHARED_VERSIONS['react-dnd-html5-backend'], '^16.0.1');
assert.strictEqual(DEFAULT_SHARED_VERSIONS['react-contexify'], '^6.0.0');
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
const runtimePlugins = ['/abs/path/host-remote-deploy-slot-plugin.js'];
assert.deepStrictEqual(pluginOptions({ runtimePlugins }).runtimePlugins, runtimePlugins);
assert.deepStrictEqual(pluginOptions({}).runtimePlugins, [], '未传 runtimePlugins 时应使用空数组');

// 覆盖值原样使用：调用方写 ^ 就是 ^，写精确版本就是精确版本，不再自动补前缀
const overridden = createMFRspackConfig({
  name: 'demo',
  shared: { lodash: { singleton: true } },
  sharedVersions: { 'echarts/': '^5.5.0', moment: '2.30.0' },
});
const mergedShared = overridden.plugins[0].options.shared;
assert.strictEqual(mergedShared.lodash.requiredVersion, '^4.17.21');
assert.strictEqual(mergedShared.lodash.singleton, true);
assert.strictEqual(mergedShared['echarts/'].requiredVersion, '^5.5.0');
assert.strictEqual(mergedShared.moment.requiredVersion, '2.30.0');
// 其他 semver 范围同样原样保留
const ranged = createMFRspackConfig({
  name: 'demo',
  sharedVersions: {
    lodash: '>=4.0.0',
    react: '1.0.0 || 2.0.0',
    'react-dom': '2.29.4 - 2.30.0',
  },
}).plugins[0].options.shared;
assert.strictEqual(ranged.lodash.requiredVersion, '>=4.0.0');
assert.strictEqual(ranged.react.requiredVersion, '1.0.0 || 2.0.0');
assert.strictEqual(ranged['react-dom'].requiredVersion, '2.29.4 - 2.30.0');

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

// --- 共享证书一致性：doctor 按显式 --to 检查各仓库证书 ---

const certRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-preset-certs-'));
fs.writeFileSync(
  path.join(certRoot, 'package.json'),
  JSON.stringify({
    dependencies: { '@module-federation/enhanced': '2.9.0' },
    scripts: { 'rewrite-env': 'node x.js' },
  }),
);
fs.mkdirSync(path.join(certRoot, 'src'));
fs.writeFileSync(path.join(certRoot, 'src', 'export-app.tsx'), '');
fs.writeFileSync(
  path.join(certRoot, 'rspack.config.js'),
  [
    'new ModuleFederationPlugin({',
    '  experiments: { asyncStartup: true },',
    '  manifest: true,',
    "  exposes: { './export-app': './src/export-app.tsx' },",
    '  shared: { react: {} },',
    '});',
    'module.exports = { devServer: { allowedHosts: "all", headers: { "Access-Control-Allow-Origin": "*" } } };',
  ].join('\n'),
);
const sharedEnv = path.join(certRoot, 'dev-certs.env');
fs.writeFileSync(sharedEnv, 'LOCAL_DEV_HOSTS={"dev":"local.shared.test"}\n');
const sharedCerts = path.join(certRoot, 'shared-certs');
const goodRoot = path.join(certRoot, 'good');
const driftRoot = path.join(certRoot, 'drift');
const goodCerts = path.join(goodRoot, 'certs');
const driftCerts = path.join(driftRoot, 'certs');
fs.mkdirSync(sharedCerts);
fs.mkdirSync(goodCerts, { recursive: true });
fs.mkdirSync(driftCerts, { recursive: true });
const certFiles = { 'local.shared.test.crt': 'SHARED-CRT', 'local.shared.test.key': 'SHARED-KEY' };
for (const [name, text] of Object.entries(certFiles)) {
  fs.writeFileSync(path.join(sharedCerts, name), text);
  fs.writeFileSync(path.join(goodCerts, name), text);
  fs.writeFileSync(path.join(driftCerts, name), text);
}
fs.writeFileSync(path.join(driftCerts, 'local.shared.test.crt'), 'DRIFTED-CRT');

const previousCertEnv = process.env.LOCAL_DEV_HOSTS;
delete process.env.LOCAL_DEV_HOSTS;
let certFindings;
let noConfigFindings;
let missingFindings;
let extraFindings;
let defaultFindings;
try {
  certFindings = doctor(certRoot, { envFile: sharedEnv, fromDir: sharedCerts, toDirs: [goodRoot, driftRoot] });
  const noConfigRoot = path.join(certRoot, 'no-config');
  fs.mkdirSync(noConfigRoot);
  noConfigFindings = doctor(noConfigRoot, { envFile: sharedEnv, fromDir: sharedCerts, toDirs: [driftRoot] });

  const missingRoot = path.join(certRoot, 'missing');
  const extraRoot = path.join(certRoot, 'extra');
  fs.mkdirSync(path.join(missingRoot, 'certs'), { recursive: true });
  fs.mkdirSync(path.join(extraRoot, 'certs'), { recursive: true });
  for (const [name, text] of Object.entries(certFiles)) {
    fs.writeFileSync(path.join(extraRoot, 'certs', name), text);
  }
  fs.writeFileSync(path.join(extraRoot, 'certs', 'unexpected.crt'), 'EXTRA');
  missingFindings = doctor(certRoot, { envFile: sharedEnv, fromDir: sharedCerts, toDirs: [missingRoot] });
  extraFindings = doctor(certRoot, { envFile: sharedEnv, fromDir: sharedCerts, toDirs: [extraRoot] });
  defaultFindings = doctor(certRoot, { envFile: sharedEnv, fromDir: sharedCerts });
} finally {
  if (previousCertEnv === undefined) delete process.env.LOCAL_DEV_HOSTS;
  else process.env.LOCAL_DEV_HOSTS = previousCertEnv;
  fs.rmSync(certRoot, { recursive: true, force: true });
}
assert.ok(
  !certFindings.some((finding) => finding.rule === 'CERT-SHARED-DRIFT' && finding.detail.includes(goodRoot)),
  '与共享证书一致的仓库不应报漂移',
);
assert.ok(
  certFindings.some(
    (finding) => finding.rule === 'CERT-SHARED-DRIFT'
      && finding.detail.includes(driftRoot)
      && finding.detail.includes('local.shared.test.crt'),
  ),
  '证书内容不同的仓库应报 CERT-SHARED-DRIFT',
);
assert.ok(noConfigFindings.some((finding) => finding.rule === 'CONFIG-FILE'), '无配置文件仍应报 CONFIG-FILE');
assert.ok(
  noConfigFindings.some((finding) => finding.rule === 'CERT-SHARED-DRIFT'),
  '无配置文件的仓库也必须执行共享证书校验',
);
assert.ok(
  missingFindings.some(
    (finding) => finding.rule === 'CERT-SHARED-DRIFT'
      && finding.detail.includes('missing')
      && finding.detail.includes('缺失'),
  ),
  '缺少证书文件应报 CERT-SHARED-DRIFT',
);
assert.ok(
  extraFindings.some(
    (finding) => finding.rule === 'CERT-SHARED-DRIFT'
      && finding.detail.includes('extra')
      && finding.detail.includes('unexpected.crt'),
  ),
  '多余证书文件应报 CERT-SHARED-DRIFT',
);
assert.ok(
  defaultFindings.some((finding) => finding.rule === 'CERT-SHARED-DRIFT' && finding.detail.includes(certRoot)),
  '省略 --to 时应检查当前仓库',
);

// --- 发布就绪：发布定位与依赖/peer 声明 ---

const releaseManifest = require('../package.json');
const [releaseMajor, releaseMinor] = releaseManifest.version.split('.').map(Number);
assert.ok(
  releaseMajor > 0 || releaseMinor >= 5,
  `preset 版本应不低于 0.5.0，实际 ${releaseManifest.version}`,
);
// 发布定位：npmjs 私有包需要付费方案（实测 402），且内网镜像只拉公共包，
// 因此以 public access 发布，「内部使用」靠约定；changesets 的发布声明与之一致
assert.strictEqual(releaseManifest.publishConfig.access, 'public', 'preset 应以 public access 发布');
assert.strictEqual(require('../.changeset/config.json').access, 'public');
// 依赖归属：工厂实际 import 的 MF 插件与 dotenvx 由 preset 自持，应用只用 peer 的构建核心
assert.ok(releaseManifest.dependencies['@module-federation/enhanced'], 'preset 应自持 MF 插件包');
assert.ok(releaseManifest.dependencies['@dotenvx/dotenvx'], 'preset 应自持 dotenvx');
assert.deepStrictEqual(
  Object.keys(releaseManifest.peerDependencies || {}),
  ['@rspack/core'],
  'MF 插件由 preset 自持后不应再要求应用安装',
);
assert.strictEqual(releaseManifest.peerDependencies['@rspack/core'], '>=1.7.4');
// 发布入口沿用既有凭证注入：dotenvx 加载 .env → 校验 token → changeset publish
assert.strictEqual(
  releaseManifest.scripts.release,
  'dotenvx run -f .env -- node scripts/check-token.js && dotenvx run -f .env -- changeset publish',
  '发布入口不应改变既有凭证注入约定',
);
// 废弃的 extends 入口不再发布
assert.ok(!releaseManifest.files.includes('rspack.base.js'), 'rspack.base.js 不应随包发布');

console.log(`smoke passed: ${findings.length} findings (${errors.length} errors), ${badRules.length} negative findings`);
