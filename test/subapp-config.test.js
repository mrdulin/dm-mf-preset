const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const cliSeam = require('./helpers/rspack-cli-seam');
const {
  BUILD_MODES,
  CONFIG_ENVS,
  assertConfigEnv,
  parseLocalDevHosts,
  resolveLocalDevHost,
  resolveLocalHostTypesUrls,
  shouldIgnoreRemoteGlobalCss,
  createSubAppRspackConfig,
} = require('../src/create-subapp-rspack-config');
const { doctor } = require('../src');

function withCwd(dir, fn) {
  const previous = process.cwd();
  process.chdir(dir);
  try {
    return fn();
  } finally {
    process.chdir(previous);
  }
}

function ruleMatches(rule, filename) {
  const test = rule && rule.test;
  // 进程内直接调用工厂拿到 RegExp；CLI 配置经过 JSON dump 后是 { __regexp: '/.../' }
  if (test instanceof RegExp) return test.test(filename);
  if (!test || typeof test.__regexp !== 'string') return false;
  const text = test.__regexp;
  const end = text.lastIndexOf('/');
  return new RegExp(text.slice(1, end), text.slice(end + 1)).test(filename);
}

function countMatchingRules(rules, filename) {
  return rules.filter((rule) => ruleMatches(rule, filename)).length;
}

function findPlugin(config, className) {
  return (config.plugins || []).find((plugin) => plugin && plugin.__class === className);
}

function findMfPlugin(config) {
  return (config.plugins || []).find(
    (plugin) => plugin && plugin.constructor.name.includes('ModuleFederation'),
  );
}

function findMfDts(config) {
  const plugin = findMfPlugin(config);
  return plugin && plugin._options && plugin._options.dts;
}

function getConsumedTypeAlias(config, remoteName) {
  const remoteTypes = findMfDts(config).consumeTypes.remoteTypeUrls[remoteName];
  return remoteTypes && remoteTypes.alias;
}

// --- 身份参数解析：通用逻辑随 preset 一起发布，应用不再自持这些函数 ---

assert.ok(CONFIG_ENVS.includes('dev') && CONFIG_ENVS.includes('prod'));
assert.doesNotThrow(() => assertConfigEnv('CONFIG_ENV', 'qa2beta'));
assert.throws(() => assertConfigEnv('CONFIG_ENV', 'unknown-env'), /不是合法环境/);

assert.deepStrictEqual(parseLocalDevHosts(undefined), {});
assert.deepStrictEqual(parseLocalDevHosts('{"qa":"zhangsan.qa.test"}'), { qa: 'zhangsan.qa.test' });
assert.throws(() => parseLocalDevHosts('{bad json'), /不是合法 JSON/);
assert.throws(() => parseLocalDevHosts('{"qa":"https://zhangsan.qa.test"}'), /纯 hostname/);

const localDevHosts = { dev: 'local.dev.test', qa: 'local.qa.test' };
assert.strictEqual(resolveLocalDevHost('qa', localDevHosts), 'local.qa.test');
assert.throws(() => resolveLocalDevHost('uat', localDevHosts), /LOCAL_DEV_HOSTS/);

// 唯一来源下所有环境的 remote 统一走绝对地址（见下方工厂契约测试对 remotes 的断言）
assert.deepStrictEqual(resolveLocalHostTypesUrls('local.dev.test', 8000), {
  zip: 'https://local.dev.test:8000/@mf-types.zip',
  api: 'https://local.dev.test:8000/@mf-types.d.ts',
});

// --- 工厂契约：只用 cwd 与三个身份参数推导完整配置 ---

const unitRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-preset-subapp-'));
fs.writeFileSync(
  path.join(unitRoot, 'package.json'),
  JSON.stringify({ name: 'unit-subapp', version: '1.0.0' }),
);
fs.writeFileSync(path.join(unitRoot, '.env'), 'CONFIG_ENV=qa\nLOCAL_MFE_PORT=3111\nLOCAL_DEV_HOSTS={"dev":"local.dev.test","qa":"local.qa.test"}\n');
// serve 分支会读取应用根目录下的自签证书，夹具里放占位文件即可
fs.mkdirSync(path.join(unitRoot, 'certs'));
fs.writeFileSync(path.join(unitRoot, 'certs', 'local.qa.test.key'), 'fake-key');
fs.writeFileSync(path.join(unitRoot, 'certs', 'local.qa.test.crt'), 'fake-cert');

const identity = {
  uniqueName: 'mfeUnitUnique',
  mfName: 'mfeUnit',
};
const deploySlotPluginPath = require.resolve('../src/host-remote-deploy-slot-plugin');

const previousArgv = process.argv.slice();
const previousTls = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
const previousNodeEnv = process.env.NODE_ENV;
// dotenvx.config 会写进程环境；夹具之间必须隔离，否则单元测试的 .env 会污染 CLI fixture
const envKeys = ['CONFIG_ENV', 'API_ENV', 'LOCAL_MFE_PORT', 'LOCAL_HOST_PORT', 'LOCAL_DEV_HOSTS'];
const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

try {
  assert.throws(
    () => withCwd(unitRoot, () => createSubAppRspackConfig(identity)),
    /buildMode 必须是 standalone 或 remote/,
  );

  // 白名单参数只接受数组：非法形状在工厂入口即失败，不把错误延迟到 rspack 运行时
  assert.throws(
    () => withCwd(unitRoot, () => createSubAppRspackConfig({ ...identity, buildMode: BUILD_MODES.STANDALONE, devServerProxy: { '/api': 'http://127.0.0.1:8080' } })),
    /devServerProxy 必须是数组/,
  );

  delete process.env.NODE_ENV;
  const devConfig = withCwd(unitRoot, () => createSubAppRspackConfig({ ...identity, buildMode: BUILD_MODES.STANDALONE }));

  assert.strictEqual(devConfig.context, unitRoot);
  assert.strictEqual(devConfig.entry, './src/standalone.tsx');
  assert.ok(devConfig.plugins.some((plugin) => plugin.constructor.name === 'HtmlRspackPlugin'));
  assert.ok(!devConfig.plugins.some((plugin) => plugin.constructor.name === 'NormalModuleReplacementPlugin'));
  assert.strictEqual(devConfig.output.uniqueName, 'mfeUnitUnique');
  assert.strictEqual(devConfig.output.path, path.join(unitRoot, 'main', 'dist'));
  assert.strictEqual(devConfig.output.publicPath, 'auto');
  assert.strictEqual(devConfig.experiments.asyncStartup, true);
  assert.strictEqual(devConfig.experiments.cache, true);
  assert.strictEqual(devConfig.resolve.alias['@'], path.join(unitRoot, 'src'));
  assert.strictEqual(devConfig.resolve.alias['react/jsx-runtime'], 'react/jsx-runtime.js');
  assert.strictEqual(devConfig.devServer.port, 3111);
  assert.strictEqual(devConfig.devServer.host, 'local.qa.test');
  assert.strictEqual(
    findMfPlugin(devConfig)._options.remotes.dmWebHost,
    'dmWebFederation@https://local.qa.test:8000/mf-manifest.json',
    '本地宿主 remote 应读取宿主 manifest，不再指向固定入口文件',
  );
  assert.deepStrictEqual(
    findMfPlugin(devConfig)._options.runtimePlugins,
    [deploySlotPluginPath],
    'dev 构建也应注入部署槽 runtime plugin，空槽信息时保持不变',
  );

  // 回归：LOCAL_DEV_HOSTS 与证书工具链共用唯一来源，shell 同名变量不得覆盖应用根 .env
  const shellHostsBefore = process.env.LOCAL_DEV_HOSTS;
  process.env.LOCAL_DEV_HOSTS = '{"dev":"local.shell.test","qa":"local.shell.test"}';
  try {
    const fileWinsConfig = withCwd(unitRoot, () => createSubAppRspackConfig({ ...identity, buildMode: BUILD_MODES.STANDALONE }));
    assert.strictEqual(
      fileWinsConfig.devServer.host,
      'local.qa.test',
      'LOCAL_DEV_HOSTS 应以应用根 .env 为准，不受 shell 环境影响',
    );
  } finally {
    if (shellHostsBefore === undefined) delete process.env.LOCAL_DEV_HOSTS;
    else process.env.LOCAL_DEV_HOSTS = shellHostsBefore;
  }

  assert.strictEqual(devConfig.devServer.historyApiFallback, true);
  assert.strictEqual(devConfig.devServer.client.overlay.runtimeErrors() instanceof Boolean, false);
  assert.strictEqual(devConfig.devServer.client.overlay.runtimeErrors(), false);
  assert.strictEqual(devConfig.devServer.client.overlay.errors, false);
  assert.strictEqual(devConfig.devServer.client.overlay.warnings, false);
  assert.strictEqual(findMfDts(devConfig).generateTypes, false, '子应用不应生成自身类型');

  // 每类文件只命中一条规则：工厂不重复注入同类规则
  assert.strictEqual(countMatchingRules(devConfig.module.rules, 'app.css'), 1);
  assert.strictEqual(countMatchingRules(devConfig.module.rules, 'app.scss'), 1);
  assert.strictEqual(countMatchingRules(devConfig.module.rules, 'typed.tsx'), 1);
  assert.deepStrictEqual(
    devConfig.module.rules.filter((rule) => rule.type === 'asset' || rule.type === 'asset/resource').length,
    3,
  );

  // CSS 目标固定为基线：不再提供环境变量覆盖入口，三条链必须共用同一取值
  const cssTargetBefore = process.env.MF_CSS_TARGETS;
  process.env.MF_CSS_TARGETS = 'chrome >= 60';
  try {
    const targetConfig = withCwd(unitRoot, () => createSubAppRspackConfig({ ...identity, buildMode: BUILD_MODES.STANDALONE }));
    const lightningTargets = (filename) => {
      const rule = targetConfig.module.rules.find((candidate) => ruleMatches(candidate, filename));
      const loader = rule.use.find((item) => item && item.loader === 'builtin:lightningcss-loader');
      return loader.options.targets;
    };
    assert.strictEqual(lightningTargets('app.css'), 'chrome >= 48', '静态 CSS 链应固定基线');
    assert.strictEqual(lightningTargets('app.scss'), 'chrome >= 48', 'scss 链应固定基线');
    const cssMinimizer = targetConfig.optimization.minimizer[1];
    const minimizerArg = cssMinimizer.options || cssMinimizer._args[0];
    assert.strictEqual(minimizerArg.minimizerOptions.targets, 'chrome >= 48', 'CSS 压缩器应固定基线');
  } finally {
    if (cssTargetBefore === undefined) delete process.env.MF_CSS_TARGETS;
    else process.env.MF_CSS_TARGETS = cssTargetBefore;
  }

  const nodeEnvPlugin = findPlugin(
    { plugins: devConfig.plugins.map((plugin) => ({ __class: plugin.constructor.name, options: plugin._args && plugin._args[0] })) },
    'DefinePlugin',
  );
  assert.ok(nodeEnvPlugin, '工厂应注册 DefinePlugin');

  // serve 才拉宿主类型；放行自签证书由调用方脚本设置，工厂不得改写进程环境
  // 子应用本地联调代理按 rspack 原生形状原样透传，工厂不拷贝、不改写数组项
  const devServerProxy = [
    { context: ['/api'], target: 'http://127.0.0.1:8080', changeOrigin: true, secure: false },
  ];
  process.argv.push('serve');
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '1';
  const serveConfig = withCwd(unitRoot, () => createSubAppRspackConfig({ ...identity, buildMode: BUILD_MODES.STANDALONE, devServerProxy }));
  assert.strictEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED, '1', '工厂不应改写进程的 TLS 校验开关');
  assert.strictEqual(serveConfig.devServer.proxy, devServerProxy, 'proxy 数组应原样透传');
  const mfPlugin = findMfPlugin(serveConfig);
  assert.ok(mfPlugin, '工厂应注册 ModuleFederationPlugin');
  assert.deepStrictEqual(mfPlugin._options.exposes, {}, 'standalone 模式不应暴露自身模块');
  assert.strictEqual(findMfDts(serveConfig).generateTypes, false, 'serve 也不应生成自身类型');
  assert.strictEqual(
    getConsumedTypeAlias(serveConfig, 'dmWebFederation'),
    'dmWebHost',
    'serve 仍应拉取宿主类型',
  );

  // remote + serve 才把 lazy compilation 的 active-module 请求指向子应用自己的绝对 origin
  assert.ok(
    !Object.prototype.hasOwnProperty.call(serveConfig, 'lazyCompilation'),
    'standalone serve 不应写 lazyCompilation',
  );
  const remoteServeConfig = withCwd(unitRoot, () => createSubAppRspackConfig({ ...identity, buildMode: BUILD_MODES.REMOTE }));
  assert.deepStrictEqual(remoteServeConfig.lazyCompilation, {
    entries: false,
    imports: true,
    serverUrl: 'https://local.qa.test:3111',
  });
  // serve 的产物在内存，磁盘产物目录不存在；拷贝 postbuild.js 不能在 serve 注册，否则 afterEmit 写盘 ENOENT
  assert.ok(
    !remoteServeConfig.plugins.some((plugin) => plugin.constructor.name === 'CopyPostbuildScriptPlugin'),
    'remote serve 不应注册 postbuild.js 拷贝插件',
  );
  process.argv.splice(process.argv.indexOf('serve'), 1);

  // build/CI 不写 proxy：dev-server 字段只在 serve 有意义；
  // 用键存在性断言而非值断言，才能区分「未写该键」与「写了值为 undefined 的键」
  const buildConfig = withCwd(unitRoot, () => createSubAppRspackConfig({ ...identity, buildMode: BUILD_MODES.REMOTE, devServerProxy }));
  assert.ok(!Object.prototype.hasOwnProperty.call(buildConfig.devServer, 'proxy'));
  assert.ok(!Object.prototype.hasOwnProperty.call(buildConfig, 'lazyCompilation'));
  assert.strictEqual(buildConfig.entry, './src/export-app.tsx');
  assert.ok(!buildConfig.plugins.some((plugin) => plugin.constructor.name === 'HtmlRspackPlugin'));
  assert.ok(buildConfig.plugins.some((plugin) => plugin.constructor.name === 'NormalModuleReplacementPlugin'));
  assert.ok(!buildConfig.plugins.some((plugin) => plugin.constructor.name === 'IgnorePlugin'));
  assert.strictEqual(findMfDts(buildConfig).generateTypes, false, 'remote build 不应生成自身类型');

  // 生产态只写占位符，绝不写真实环境值；CI 不读 .env / 证书
  // 复现线上发布：CI 不提供 CONFIG_ENV，生产构建不得因此回落到本地 dev remote
  delete process.env.CONFIG_ENV;
  process.env.NODE_ENV = 'production';
  // 生产构建即使传了 proxy 也不写：CI 产物里不应残留任何本地联调配置
  const prodConfig = withCwd(unitRoot, () => createSubAppRspackConfig({ ...identity, buildMode: BUILD_MODES.REMOTE, devServerProxy }));
  assert.strictEqual(prodConfig.output.publicPath, 'PUBLIC_PATH_OVERRIDE/');
  const prodMfPlugin = findMfPlugin(prodConfig);
  assert.strictEqual(
    prodMfPlugin._options.remotes.dmWebHost,
    'dmWebFederation@/quote-web/mf-manifest.json',
    '生产构建应保留部署目录的宿主 manifest 作为无槽信息时的回退入口',
  );
  assert.deepStrictEqual(
    prodMfPlugin._options.runtimePlugins,
    [deploySlotPluginPath],
    '生产构建应注入部署槽 runtime plugin，由运行时代替写死 /quote-web/',
  );
  assert.strictEqual(
    prodMfPlugin._options.filename,
    'remoteEntry.[contenthash:8].js',
    '子应用 remoteEntry 应带 contenthash，规避 CDN 长期缓存旧入口',
  );
  // NODE_ENV 在工厂被调用时才生效：加载模块后切到 production，mode 与 NODE_ENV 定义都必须是生产值
  assert.strictEqual(prodConfig.mode, 'production');
  const nodeEnvDefine = prodConfig.plugins.find((plugin) => plugin.constructor.name === 'DefinePlugin');
  assert.deepStrictEqual(nodeEnvDefine._args[0], { 'process.env.NODE_ENV': '"production"' });
  assert.ok(!prodConfig.plugins.some((plugin) => plugin.constructor.name === 'HtmlRspackPlugin'));
  assert.deepStrictEqual(prodMfPlugin._options.exposes, { './export-app': './src/export-app.tsx' });
  assert.strictEqual(findMfDts(prodConfig).generateTypes, false, '生产构建不应生成自身类型');
  for (const resource of [
    '@dm/dmui-v4/dist/dmui-v4.css',
    'antd/dist/antd.css',
    'antd/es/table/style/css',
    'antd/lib/empty/style/css',
    'tailwindcss/tailwind.css',
  ]) {
    assert.strictEqual(shouldIgnoreRemoteGlobalCss(resource, '/src'), true, `应忽略 ${resource}`);
  }
  for (const resource of ['antd/es/table/index', './src/app.scss', 'antdV4/lib/locale-provider/zh_CN']) {
    assert.strictEqual(shouldIgnoreRemoteGlobalCss(resource, '/src'), false, `不应忽略 ${resource}`);
  }
  assert.strictEqual(prodConfig.devServer.server, undefined);
  assert.ok(!Object.prototype.hasOwnProperty.call(prodConfig.devServer, 'proxy'), '生产构建不应写入本地联调代理');
} finally {
  process.argv.splice(0, process.argv.length, ...previousArgv);
  if (previousTls === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  else process.env.NODE_TLS_REJECT_UNAUTHORIZED = previousTls;
  if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = previousNodeEnv;
  for (const key of envKeys) {
    if (previousEnv[key] === undefined) delete process.env[key];
    else process.env[key] = previousEnv[key];
  }
  fs.rmSync(unitRoot, { recursive: true, force: true });
}

// --- 真实 CLI 构建：工厂输出可直接被 rspack 消费，发布脚本随产物交付 ---

const fixture = cliSeam.createFixtureApp(
  {
    'package.json': JSON.stringify({ name: 'fixture-subapp', version: '1.0.0', private: true }),
    'rspack.config.js': [
      "const { createSubAppRspackConfig } = require('@d-matrix/mf-preset');",
      'module.exports = createSubAppRspackConfig({',
      '  uniqueName: "fixtureSubAppUnique",',
      '  mfName: "fixtureSubApp",',
      '  buildMode: process.env.MF_BUILD_MODE,',
      '});',
    ].join('\n'),
    'src/standalone.tsx': "import './app.scss';\nconsole.log('standalone');\n",
    'src/export-app.tsx': [
      "import './app.scss';",
      "import './local.css';",
      "import '@dm/dmui-v4/dist/dmui-v4.css';",
      "import 'antd/dist/antd.css';",
      "import 'antd/lib/empty/style/css';",
      "import 'tailwindcss/tailwind.css';",
      'export default () => null;',
    ].join('\n'),
    'src/app.scss': '.fixture-app { color: #ff0000; }\n',
    'src/local.css': '.fixture-local { color: #123456; }\n',
    'src/index.html': '<!doctype html><html><head><meta name="version" content="<%= VERSION %>"><meta name="env" content="<%= CONFIG_ENV %>"></head><body><div id="root"></div></body></html>',
    'node_modules/@dm/dmui-v4/dist/dmui-v4.css': '.fixture-dmui { color: #111111; }\n',
    'node_modules/antd/dist/antd.css': '.fixture-antd { color: #222222; }\n',
    'node_modules/antd/lib/empty/style/css.js': "import './index.css';\n",
    'node_modules/antd/lib/empty/style/index.css': '.fixture-antd-empty { color: #333333; }\n',
    'node_modules/tailwindcss/tailwind.css': '.fixture-tailwind { color: #444444; }\n',
  },
  { linkPackages: ['@rspack/core'] },
);

try {
  const env = { NODE_ENV: 'production', MF_BUILD_MODE: BUILD_MODES.REMOTE };
  const build = cliSeam.runBuild(fixture.dir, { env });
  assert.strictEqual(build.status, 0, `sub-app build failed:\n${build.stdout}\n${build.stderr}`);

  const dist = path.join(fixture.dir, 'main', 'dist');
  const distFiles = fs.readdirSync(dist);
  assert.ok(distFiles.some((file) => /^main\.[a-f0-9]{8}\.js$/.test(file)), '入口文件应带 contenthash');
  const remoteEntryFile = distFiles.find((file) => /^remoteEntry\.[a-f0-9]{8}\.js$/.test(file));
  assert.ok(remoteEntryFile, 'remoteEntry 应带 contenthash');
  const manifest = JSON.parse(fs.readFileSync(path.join(dist, 'mf-manifest.json'), 'utf8'));
  assert.strictEqual(
    manifest.metaData.remoteEntry.name,
    remoteEntryFile,
    'manifest 应记录哈希后的真实入口文件名，供消费方解析',
  );
  for (const asset of ['mf-manifest.json', 'postbuild.js']) {
    assert.ok(fs.existsSync(path.join(dist, asset)), `产物缺失：${asset}`);
  }
  assert.ok(!fs.existsSync(path.join(dist, 'remoteEntry.js')), '不应再产出固定名 remoteEntry.js');
  assert.ok(!fs.existsSync(path.join(dist, 'index.html')), 'remote 模式不应产出独立页面 HTML');

  const cssFiles = distFiles.filter((file) => file.endsWith('.css'));
  assert.ok(cssFiles.length > 0, '应产出 CSS 文件');
  for (const file of cssFiles) {
    assert.ok(/^[a-z0-9-]+\.[a-f0-9]{8}\.css$/.test(file), `CSS 产物应带 contenthash：${file}`);
  }
  assert.ok(!distFiles.includes('styles.css'), '不应再产出固定名 styles.css');

  const css = distFiles
    .filter((file) => file.endsWith('.css'))
    .map((file) => fs.readFileSync(path.join(dist, file), 'utf8'))
    .join('\n');
  for (const token of ['fixture-dmui', 'fixture-antd', 'fixture-antd-empty', 'fixture-tailwind']) {
    assert.ok(!css.includes(token), `remote 产物不应包含全局样式：${token}`);
  }
  assert.ok(css.includes('fixture-local'), 'remote 产物仍应包含应用自身样式');

  // 排除的样式是副作用导入：rspack 不能把它们变成运行时抛 MODULE_NOT_FOUND 的桩。
  // 只查 CSS 会漏掉这一层——IgnorePlugin 的实现正是产出 JS 桩而能通过上面的 CSS 断言。
  const js = distFiles
    .filter((file) => file.endsWith('.js'))
    .map((file) => fs.readFileSync(path.join(dist, file), 'utf8'))
    .join('\n');
  for (const file of cssFiles) {
    assert.ok(js.includes(file), `运行时 CSS 加载器应引用带哈希的 CSS 文件名：${file}`);
  }
  for (const token of ['dm-mf-preset-host-remote-deploy-slot', 'SUBPATH_OVERRIDE']) {
    assert.ok(js.includes(token), `remote 产物应打包部署槽 runtime plugin：${token}`);
  }
  for (const token of [
    'antd/lib/empty/style/css',
    'antd/dist/antd.css',
    '@dm/dmui-v4/dist/dmui-v4.css',
    'tailwindcss/tailwind.css',
  ]) {
    assert.ok(!js.includes(`Cannot find module '${token}'`), `remote 产物不应含被排除样式的缺失桩：${token}`);
  }

  const cliConfig = cliSeam.loadCliConfig(fixture.dir, { env });
  assert.strictEqual(cliConfig.output.uniqueName, 'fixtureSubAppUnique');
  assert.strictEqual(cliConfig.mode, 'production');
  assert.deepStrictEqual(cliConfig.target, ['web', 'es5']);
  assert.strictEqual(countMatchingRules(cliConfig.module.rules, 'app.scss'), 1);
  assert.strictEqual(countMatchingRules(cliConfig.module.rules, 'export-app.tsx'), 1);
  const cliMfPlugin = cliSeam.findPlugins(cliConfig, 'ModuleFederationPlugin');
  assert.strictEqual(cliMfPlugin.length, 1);
  assert.deepStrictEqual(cliMfPlugin[0].options.exposes, { './export-app': './src/export-app.tsx' });
  const defineEntries = cliSeam.findPlugins(cliConfig, 'DefinePlugin');
  assert.ok(defineEntries.length >= 2, 'NODE_ENV 与 CONFIG_ENV 应分别定义');
  assert.ok(
    defineEntries.some((plugin) => plugin.options && plugin.options.CONFIG_ENV === '"CONFIG_ENV_OVERRIDE"'),
    '生产构建应写入 CONFIG_ENV_OVERRIDE',
  );
  assert.strictEqual(cliConfig.devServer.port, 3002);

  // optimization 基线同样由工厂下发：minimizer 组合、CSS 目标与 splitChunks 分组
  assert.deepStrictEqual(
    cliConfig.optimization.minimizer.map((plugin) => plugin.__class),
    ['SwcJsMinimizerRspackPlugin', 'LightningCssMinimizerRspackPlugin'],
  );
  assert.deepStrictEqual(cliConfig.optimization.minimizer[1].options.minimizerOptions, {
    targets: 'chrome >= 48',
    errorRecovery: false,
  });
  assert.strictEqual(cliConfig.optimization.splitChunks.chunks, 'all');
  assert.deepStrictEqual(Object.keys(cliConfig.optimization.splitChunks.cacheGroups), ['vendors', 'styles']);
  assert.strictEqual(cliConfig.optimization.splitChunks.cacheGroups.styles.enforce, true);
  assert.strictEqual(cliConfig.optimization.splitChunks.cacheGroups.styles.priority, -10);

  // 新工厂是 doctor 认可的合法配置形态，CI 模板不会误报缺少 MF 插件
  const doctorErrors = doctor(fixture.dir).filter((finding) => finding.level === 'error');
  assert.deepStrictEqual(doctorErrors, [], `doctor 错误：${JSON.stringify(doctorErrors)}`);

  // 发布脚本在产物目录直接运行：外部流水线的调用方式不变
  fs.writeFileSync(path.join(dist, 'probe.txt'), 'VERSION_OVERRIDE CONFIG_ENV_OVERRIDE PUBLIC_PATH_OVERRIDE');
  // 单个产物不可写时只记录错误并跳过，不能让整个发布脚本中止
  const readonlyPath = path.join(dist, 'readonly.txt');
  fs.writeFileSync(readonlyPath, 'VERSION_OVERRIDE');
  fs.chmodSync(readonlyPath, 0o444);
  const post = spawnSync(process.execPath, ['postbuild.js', 'version=1.2.3', 'env=qa'], {
    cwd: dist,
    encoding: 'utf8',
  });
  assert.strictEqual(post.status, 0, `postbuild failed:\n${post.stdout}\n${post.stderr}`);
  assert.strictEqual(
    fs.readFileSync(path.join(dist, 'probe.txt'), 'utf8'),
    '1.2.3 qa /fixture-subapp/',
    '三个占位符应由 preset 交付的脚本按 package.json 名称替换',
  );
  assert.strictEqual(fs.readFileSync(readonlyPath, 'utf8'), 'VERSION_OVERRIDE', '不可写产物应被跳过');
  fs.chmodSync(readonlyPath, 0o644);
} finally {
  fixture.cleanup();
}

console.log('subapp config passed');
