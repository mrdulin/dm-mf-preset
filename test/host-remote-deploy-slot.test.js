const assert = require('assert');
const createHostRemoteDeploySlotPlugin = require('../src/host-remote-deploy-slot-plugin');

function withWindow(windowValue, fn) {
  const hadWindow = Object.prototype.hasOwnProperty.call(global, 'window');
  const previousWindow = global.window;
  if (windowValue === undefined) delete global.window;
  else global.window = windowValue;
  try {
    return fn();
  } finally {
    if (hadWindow) global.window = previousWindow;
    else delete global.window;
  }
}

const plugin = createHostRemoteDeploySlotPlugin();
assert.strictEqual(typeof plugin.name, 'string');
assert.ok(plugin.name, 'runtime plugin 必须有 name');

function runBeforeRegisterRemote(windowValue, remote) {
  return withWindow(windowValue, () => {
    plugin.beforeRegisterRemote({ remote });
    return remote;
  });
}

for (const slot of ['quote-web', 'quote-web-rc', 'quote-web-preview']) {
  const remote = runBeforeRegisterRemote(
    { SUBPATH: slot },
    { name: 'dmWebFederation', alias: 'dmWebHost', entry: '/quote-web/mf-manifest.json' },
  );
  assert.strictEqual(
    remote.entry,
    `/${slot}/mf-manifest.json`,
    `部署槽 ${slot} 应把宿主 remote 指向同槽 manifest`,
  );
}

const fallbackEntries = ['/quote-web/mf-manifest.json', 'https://local.qa.test:8000/mf-manifest.json'];
const fallbackScenarios = [
  ['无 window', undefined, {}],
  ['SUBPATH 缺失', {}, {}],
  ['SUBPATH 为空字符串', { SUBPATH: '' }, {}],
  ['SUBPATH 不是字符串', { SUBPATH: 123 }, {}],
  ['SUBPATH 仍是未替换占位符', { SUBPATH: 'SUBPATH_OVERRIDE' }, {}],
  ['SUBPATH 含路径分隔符', { SUBPATH: 'quote-web-rc/../quote-web' }, {}],
  ['SUBPATH 含空格', { SUBPATH: 'quote-web rc' }, {}],
  ['SUBPATH 是绝对 URL', { SUBPATH: 'https://evil.test' }, {}],
  ['SUBPATH 含点号', { SUBPATH: 'quote.web' }, {}],
  ['SUBPATH 只含空白', { SUBPATH: '   ' }, {}],
];
for (const [label, windowValue] of fallbackScenarios) {
  for (const fallbackEntry of fallbackEntries) {
    const remote = runBeforeRegisterRemote(windowValue, {
      name: 'dmWebFederation',
      alias: 'dmWebHost',
      entry: fallbackEntry,
    });
    assert.strictEqual(
      remote.entry,
      fallbackEntry,
      `${label} 时应保留构建期入口 ${fallbackEntry}`,
    );
  }
}

const otherRemote = runBeforeRegisterRemote(
  { SUBPATH: 'quote-web-rc' },
  { name: 'someOtherRemote', entry: '/other/mf-manifest.json' },
);
assert.strictEqual(otherRemote.entry, '/other/mf-manifest.json', '其他 remote 不应被改写');

// 真实 MF runtime 生命周期校验：插件必须挂在 beforeRegisterRemote，且在 remote 注册前生效。
withWindow({ SUBPATH: 'quote-web-rc', location: { origin: 'https://host.test' } }, () => {
  const { ModuleFederation } = require('@module-federation/runtime-core');
  const runtime = new ModuleFederation({
    name: 'probe',
    remotes: [
      {
        alias: 'dmWebHost',
        name: 'dmWebFederation',
        entry: '/quote-web/mf-manifest.json',
        shareScope: 'default',
        externalType: 'script',
      },
    ],
    plugins: [createHostRemoteDeploySlotPlugin()],
  });
  assert.strictEqual(
    runtime.options.remotes[0].entry,
    '/quote-web-rc/mf-manifest.json',
    'MF runtime 应通过 beforeRegisterRemote 改写宿主 remote entry',
  );
});

console.log('host remote deploy slot passed');
