const fs = require('fs');
const path = require('path');
const dotenvx = require('@dotenvx/dotenvx');
const { parseLocalDevHosts } = require('./create-subapp-rspack-config');

function readCertHosts(envFile, label) {
  const envText = fs.readFileSync(path.resolve(envFile), 'utf8');
  const hosts = parseLocalDevHosts(dotenvx.parse(envText, { processEnv: {} }).LOCAL_DEV_HOSTS);
  const hostNames = [...new Set(Object.values(hosts))];
  if (hostNames.length === 0) {
    throw new Error(`[${label}] 共享配置缺少 LOCAL_DEV_HOSTS，无法处理证书；请先配置本地开发域名。`);
  }
  return hostNames;
}

function readSharedCertBytes(envFile, fromDir, label) {
  const hostNames = readCertHosts(envFile, label);
  const source = path.resolve(fromDir);
  const files = hostNames.flatMap((host) => [`${host}.crt`, `${host}.key`]);
  const sourceBytes = new Map();
  for (const name of files) {
    const sourcePath = path.join(source, name);
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`[${label}] 共享证书缺少 ${name}`);
    }
    sourceBytes.set(name, fs.readFileSync(sourcePath));
  }
  return { hostNames, files, sourceBytes };
}

function findCertDrift(target, files, sourceBytes) {
  const existingCerts = fs.existsSync(target)
    ? fs.readdirSync(target).filter((name) => /\.(crt|key)$/.test(name))
    : [];
  const extra = existingCerts.filter((name) => !files.includes(name));
  const problems = files.flatMap((name) => {
    const targetPath = path.join(target, name);
    if (!fs.existsSync(targetPath)) return [{ kind: 'missing', name, message: `${name} 缺失` }];
    if (!fs.readFileSync(targetPath).equals(sourceBytes.get(name))) {
      return [{ kind: 'mismatch', name, message: `${name} 与共享证书不一致` }];
    }
    return [];
  });
  return { extra, problems };
}

module.exports = { readCertHosts, readSharedCertBytes, findCertDrift };
