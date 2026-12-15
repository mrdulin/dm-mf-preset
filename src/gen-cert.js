// 一次性生成本地开发证书：从应用根 .env 的 LOCAL_DEV_HOSTS 读取全部域名，
// 为每个域名调用 openssl 生成 certs/<host>.key 与 certs/<host>.crt。
// 不读 .env.example、不内置域名兜底，缺配置时明确报错。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { readCertHosts } = require('./shared-certs');

function generateDevCerts(options = {}) {
  const opts = typeof options === 'string' ? { root: options } : options;
  const cwd = path.resolve(opts.root || process.cwd());
  const envPath = path.resolve(cwd, opts.envFile || '.env');
  const hostNames = readCertHosts(envPath, 'gen:cert');

  const certsDir = path.resolve(cwd, opts.outDir || 'certs');
  fs.mkdirSync(certsDir, { recursive: true });
  const isWindows = os.platform() === 'win32';
  const opensslEnv = isWindows ? { ...process.env, MSYS_NO_PATHCONV: '1' } : process.env;
  for (const host of hostNames) {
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
  return hostNames;
}

module.exports = { generateDevCerts };
