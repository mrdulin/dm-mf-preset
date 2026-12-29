const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { generateDevCerts } = require('../src/gen-cert');

const CLI_BIN = path.resolve(__dirname, '..', 'src', 'cli.js');

function runCli(args, cwd) {
  return spawnSync(process.execPath, [CLI_BIN, ...args], { cwd, encoding: 'utf8' });
}

function readCertText(crtPath) {
  return execFileSync('openssl', ['x509', '-in', crtPath, '-noout', '-text'], { encoding: 'utf8' });
}

function withCwd(dir, fn) {
  const previous = process.cwd();
  process.chdir(dir);
  try {
    return fn();
  } finally {
    process.chdir(previous);
  }
}

const envKeys = ['LOCAL_DEV_HOSTS', 'CONFIG_ENV'];
const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
try {
  // 正常路径：.env 的 LOCAL_DEV_HOSTS 全部 value 都生成一对证书
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-gen-cert-'));
  fs.writeFileSync(
    path.join(root, '.env'),
    'CONFIG_ENV=qa\nLOCAL_DEV_HOSTS={"dev":"local.dev.test","qa":"local.qa.test"}\n',
  );
  try {
    delete process.env.LOCAL_DEV_HOSTS;
    withCwd(root, () => generateDevCerts(root));
    for (const host of ['local.dev.test', 'local.qa.test']) {
      const key = fs.readFileSync(path.join(root, 'certs', `${host}.key`), 'utf8');
      const crt = fs.readFileSync(path.join(root, 'certs', `${host}.crt`), 'utf8');
      assert.ok(key.includes('PRIVATE KEY'), `${host}.key 应为 PEM 私钥`);
      assert.ok(crt.includes('CERTIFICATE'), `${host}.crt 应为 PEM 证书`);
      assert.ok(readCertText(path.join(root, 'certs', `${host}.crt`)).includes(`DNS:${host}`), `${host}.crt 的 SAN 应包含该域名`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  // 外部共享配置：从仓库外的 .env 读域名，写到外部 outDir
  const configRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-gen-cert-config-'));
  const sharedDir = path.join(configRoot, 'certs');
  const appRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-gen-cert-app-'));
  fs.writeFileSync(
    path.join(configRoot, 'dev-certs.env'),
    'LOCAL_DEV_HOSTS={"dev":"local.shared.test"}\n',
  );
  try {
    delete process.env.LOCAL_DEV_HOSTS;
    withCwd(appRoot, () => generateDevCerts({
      envFile: path.join(configRoot, 'dev-certs.env'),
      outDir: sharedDir,
    }));
    assert.ok(fs.existsSync(path.join(sharedDir, 'local.shared.test.crt')), '外部目录应有证书');
    assert.ok(readCertText(path.join(sharedDir, 'local.shared.test.crt')).includes('DNS:local.shared.test'));
    assert.ok(!fs.existsSync(path.join(appRoot, 'certs')), '不应在应用仓库生成证书');
  } finally {
    fs.rmSync(configRoot, { recursive: true, force: true });
    fs.rmSync(appRoot, { recursive: true, force: true });
  }

  // --env-file 应覆盖 shell 里已有的 LOCAL_DEV_HOSTS
  const overrideRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-gen-cert-override-'));
  fs.writeFileSync(
    path.join(overrideRoot, '.env'),
    'LOCAL_DEV_HOSTS={"dev":"local.file-wins.test"}\n',
  );
  try {
    process.env.LOCAL_DEV_HOSTS = '{"dev":"local.shell.test"}';
    generateDevCerts(overrideRoot);
    assert.ok(fs.existsSync(path.join(overrideRoot, 'certs', 'local.file-wins.test.crt')), '应以 .env 的域名为准');
    assert.ok(!fs.existsSync(path.join(overrideRoot, 'certs', 'local.shell.test.crt')), '不应读取 shell 环境变量');
  } finally {
    fs.rmSync(overrideRoot, { recursive: true, force: true });
  }

  // 缺 LOCAL_DEV_HOSTS：明确报错，不静默回落
  const missingRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-gen-cert-missing-'));
  fs.writeFileSync(path.join(missingRoot, '.env'), 'CONFIG_ENV=qa\n');
  try {
    delete process.env.LOCAL_DEV_HOSTS;
    assert.throws(
      () => withCwd(missingRoot, () => generateDevCerts(missingRoot)),
      /LOCAL_DEV_HOSTS/,
    );
    assert.ok(!fs.existsSync(path.join(missingRoot, 'certs')), '报错前不应创建 certs 目录');
  } finally {
    fs.rmSync(missingRoot, { recursive: true, force: true });
  }

  // --if-empty：空目录（含只有非证书文件）首次生成；已有 .crt/.key 时报错且不覆盖
  const ifEmptyRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-gen-cert-if-empty-'));
  fs.writeFileSync(
    path.join(ifEmptyRoot, '.env'),
    'LOCAL_DEV_HOSTS={"dev":"local.if-empty.test"}\n',
  );
  try {
    delete process.env.LOCAL_DEV_HOSTS;
    fs.mkdirSync(path.join(ifEmptyRoot, 'certs'));
    fs.writeFileSync(path.join(ifEmptyRoot, 'certs', 'README.txt'), 'not-a-cert');
    withCwd(ifEmptyRoot, () => generateDevCerts({ root: ifEmptyRoot, ifEmpty: true }));
    const crtPath = path.join(ifEmptyRoot, 'certs', 'local.if-empty.test.crt');
    assert.ok(fs.existsSync(crtPath), '无证书时 --if-empty 应正常生成');
    const firstCrt = fs.readFileSync(crtPath, 'utf8');

    assert.throws(
      () => withCwd(ifEmptyRoot, () => generateDevCerts({ root: ifEmptyRoot, ifEmpty: true })),
      /--if-empty/,
    );
    assert.strictEqual(fs.readFileSync(crtPath, 'utf8'), firstCrt, '已有证书时不得覆盖');
  } finally {
    fs.rmSync(ifEmptyRoot, { recursive: true, force: true });
  }

  // --if-empty 在 CLI 上可解析且第二次执行以非零退出、不覆盖
  const cliIfEmptyRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-gen-cert-cli-if-empty-'));
  fs.writeFileSync(
    path.join(cliIfEmptyRoot, '.env'),
    'LOCAL_DEV_HOSTS={"dev":"local.cli-if-empty.test"}\n',
  );
  try {
    const first = runCli(['gen:cert', '--if-empty'], cliIfEmptyRoot);
    assert.strictEqual(first.status, 0, `首次 --if-empty 应成功：\n${first.stdout}\n${first.stderr}`);
    const crtPath = path.join(cliIfEmptyRoot, 'certs', 'local.cli-if-empty.test.crt');
    const firstCrt = fs.readFileSync(crtPath, 'utf8');

    const second = runCli(['gen:cert', '--if-empty'], cliIfEmptyRoot);
    assert.strictEqual(second.status, 1, '已有证书时 --if-empty 应失败退出');
    assert.match(second.stderr, /--if-empty/);
    assert.strictEqual(fs.readFileSync(crtPath, 'utf8'), firstCrt, '已有证书时不得覆盖');
  } finally {
    fs.rmSync(cliIfEmptyRoot, { recursive: true, force: true });
  }
} finally {
  for (const key of envKeys) {
    if (previousEnv[key] === undefined) delete process.env[key];
    else process.env[key] = previousEnv[key];
  }
}
