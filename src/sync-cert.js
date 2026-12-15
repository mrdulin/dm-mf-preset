const fs = require('fs');
const path = require('path');
const { readSharedCertBytes, findCertDrift } = require('./shared-certs');

function syncSharedCerts({ envFile, fromDir, toDirs }) {
  if (!envFile || !fromDir || !Array.isArray(toDirs) || toDirs.length === 0) {
    throw new Error('[sync:cert] 需要 --env-file、--from 与至少一个 --to');
  }
  const { hostNames, files, sourceBytes } = readSharedCertBytes(envFile, fromDir, 'sync:cert');

  const results = toDirs.map((toDir) => {
    const appRoot = path.resolve(toDir);
    const target = path.join(appRoot, 'certs');
    const { problems } = findCertDrift(target, files, sourceBytes);
    const conflict = problems.find((problem) => problem.kind === 'mismatch');
    if (conflict) return { dir: appRoot, status: 'error', detail: conflict.message };
    if (problems.length === 0) return { dir: appRoot, status: 'skipped' };

    fs.mkdirSync(target, { recursive: true });
    for (const name of files) {
      fs.writeFileSync(path.join(target, name), sourceBytes.get(name));
    }
    return { dir: appRoot, status: 'copied' };
  });

  return { hosts: hostNames, results };
}

module.exports = { syncSharedCerts };
