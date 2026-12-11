// 一次性生成本地开发证书：从应用根 .env 的 LOCAL_DEV_HOSTS 读取全部域名，
// 为每个域名调用 openssl 生成 certs/<host>.key 与 certs/<host>.crt。
// 不读 .env.example、不内置域名兜底，缺配置时明确报错。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const dotenvx = require('@dotenvx/dotenvx');
const { parseLocalDevHosts } = require('./create-subapp-rspack-config');

function generateDevCerts(root) {
  const cwd = path.resolve(root || process.cwd());
  dotenvx.config({ path: path.resolve(cwd, '.env'), quiet: true });
  const hosts = parseLocalDevHosts(process.env.LOCAL_DEV_HOSTS);
  const values = [...new Set(Object.values(hosts))];
  if (values.length === 0) {
    throw new Error('[gen:cert] .env 缺少 LOCAL_DEV_HOSTS，无法生成证书；请先配置本地开发域名。');
  }

  const certsDir = path.resolve(cwd, 'certs');
  fs.mkdirSync(certsDir, { recursive: true });
  const isWindows = os.platform() === 'win32';
  const opensslEnv = isWindows ? { ...process.env, MSYS_NO_PATHCONV: '1' } : process.env;
  for (const host of values) {
    const keyPath = path.join(certsDir, `${host}.key`);
    const crtPath = path.join(certsDir, `${host}.crt`);
    execFileSync(
      'openssl',
      [
        'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
        '-keyout', keyPath,
        '-out', crtPath,
        '-days', '365',
        '-subj', `/CN=${host}`,
        '-addext', `subjectAltName=DNS:${host}`,
      ],
      { cwd, env: opensslEnv, stdio: 'pipe' },
    );
    console.log(`[gen:cert] 已生成 ${host} 的证书`);
  }
  return values;
}

module.exports = { generateDevCerts };
