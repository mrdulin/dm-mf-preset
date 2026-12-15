const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { syncSharedCerts } = require('../src/sync-cert');

function readTree(dir) {
  return Object.fromEntries(
    fs.readdirSync(dir).map((name) => [name, fs.readFileSync(path.join(dir, name), 'utf8')]),
  );
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-sync-cert-'));
const envFile = path.join(root, 'dev-certs.env');
const fromDir = path.join(root, 'shared-certs');
const emptyTarget = path.join(root, 'empty-app');
const matchingTarget = path.join(root, 'matching-app');
const conflictingTarget = path.join(root, 'conflicting-app');
const emptyCerts = path.join(emptyTarget, 'certs');
const matchingCerts = path.join(matchingTarget, 'certs');
const conflictingCerts = path.join(conflictingTarget, 'certs');
fs.writeFileSync(envFile, 'LOCAL_DEV_HOSTS={"dev":"local.shared.test","qa":"local.qa.test"}\n');
fs.mkdirSync(fromDir);
for (const [name, text] of Object.entries({
  'local.shared.test.crt': 'SHARED-CRT',
  'local.shared.test.key': 'SHARED-KEY',
  'local.qa.test.crt': 'QA-CRT',
  'local.qa.test.key': 'QA-KEY',
})) {
  fs.writeFileSync(path.join(fromDir, name), text);
}
fs.mkdirSync(matchingCerts, { recursive: true });
fs.writeFileSync(path.join(matchingCerts, 'local.shared.test.crt'), 'SHARED-CRT');
fs.writeFileSync(path.join(matchingCerts, 'local.shared.test.key'), 'SHARED-KEY');
fs.writeFileSync(path.join(matchingCerts, 'local.qa.test.crt'), 'QA-CRT');
fs.writeFileSync(path.join(matchingCerts, 'local.qa.test.key'), 'QA-KEY');
fs.mkdirSync(conflictingCerts, { recursive: true });
fs.writeFileSync(path.join(conflictingCerts, 'local.shared.test.crt'), 'DIFFERENT-CRT');
fs.writeFileSync(path.join(conflictingCerts, 'local.shared.test.key'), 'SHARED-KEY');
fs.writeFileSync(path.join(conflictingCerts, 'local.qa.test.crt'), 'QA-CRT');
fs.writeFileSync(path.join(conflictingCerts, 'local.qa.test.key'), 'QA-KEY');

const previousEnv = process.env.LOCAL_DEV_HOSTS;
delete process.env.LOCAL_DEV_HOSTS;
try {
  const result = syncSharedCerts({ envFile, fromDir, toDirs: [emptyTarget, matchingTarget, conflictingTarget] });

  assert.deepStrictEqual(result.hosts, ['local.shared.test', 'local.qa.test']);
  assert.deepStrictEqual(readTree(emptyCerts), readTree(fromDir), '空仓库应在 certs/ 复制全部证书');
  assert.deepStrictEqual(readTree(matchingCerts), readTree(fromDir), '相同目录应保持原样');
  assert.strictEqual(readTree(conflictingCerts)['local.shared.test.crt'], 'DIFFERENT-CRT', '冲突文件不应被覆盖');
  assert.deepStrictEqual(result.results, [
    { dir: emptyTarget, status: 'copied' },
    { dir: matchingTarget, status: 'skipped' },
    {
      dir: conflictingTarget,
      status: 'error',
      detail: 'local.shared.test.crt 与共享证书不一致',
    },
  ]);

  process.env.LOCAL_DEV_HOSTS = '{"dev":"local.shell.test"}';
  const overrideResult = syncSharedCerts({ envFile, fromDir, toDirs: [emptyTarget] });
  assert.deepStrictEqual(overrideResult.hosts, ['local.shared.test', 'local.qa.test'], '应以共享 .env 为准，不受 shell 环境影响');
} finally {
  if (previousEnv === undefined) delete process.env.LOCAL_DEV_HOSTS;
  else process.env.LOCAL_DEV_HOSTS = previousEnv;
  fs.rmSync(root, { recursive: true, force: true });
}
