// 一次性生成本地开发证书：从应用根 .env 的 LOCAL_DEV_HOSTS 读取全部域名，
// 为每个域名调用 openssl 生成 certs/<host>.key 与 certs/<host>.crt。
// 不读 .env.example、不内置域名兜底，缺配置时明确报错。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { readCertHosts } = require('./shared-certs');

// 目标目录中已存在的证书文件名（只认 .crt / .key，忽略其它文件）。
function findExistingCertFiles(certsDir) {
  if (!fs.existsSync(certsDir)) return [];
  return fs.readdirSync(certsDir).filter((name) => /\.(crt|key)$/.test(name)).sort();
}

function generateDevCerts(options = {}) {
  const opts = typeof options === 'string' ? { root: options } : options;
  const cwd = path.resolve(opts.root || process.cwd());
  const envPath = path.resolve(cwd, opts.envFile || '.env');
  const hostNames = readCertHosts(envPath, 'gen:cert');

  const certsDir = path.resolve(cwd, opts.outDir || 'certs');
  if (opts.ifEmpty) {
    const existing = findExistingCertFiles(certsDir);
    if (existing.length > 0) {
      throw new Error(
        `${certsDir} 已存在证书（${existing.join(', ')}），--if-empty 不覆盖；如需重新生成请先移走旧证书，或复制已生成的 certs/ 目录复用同一套证书。`,
      );
    }
  }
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
