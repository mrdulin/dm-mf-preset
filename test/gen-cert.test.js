const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { generateDevCerts } = require('../src/gen-cert');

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
} finally {
  for (const key of envKeys) {
    if (previousEnv[key] === undefined) delete process.env[key];
    else process.env[key] = previousEnv[key];
  }
}
