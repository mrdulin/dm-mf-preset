// CLI 依赖隔离：doctor / gen:cert / sync:cert 的加载路径不得触发构建期重依赖。
// 用 helpers/block-build-deps.cjs 拦截 @rspack/core、postcss、@module-federation/enhanced 解析，
// 命中即抛错，再以子进程运行真实 CLI，确保将来某处顶层 require 把重依赖带回 CLI 路径时立即失败。
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const CLI_BIN = path.join(REPO_ROOT, 'src', 'cli.js');
const PRELOAD = path.join(__dirname, 'helpers', 'block-build-deps.cjs');

function runCli(args, cwd) {
  return spawnSync(process.execPath, ['--require', PRELOAD, CLI_BIN, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function assertIsolated(result, label) {
  assert.ok(
    !result.stderr.includes('[cli-isolation]'),
    `${label} 不应加载构建依赖：\n${result.stderr}`,
  );
}

function assertSucceeded(result, label) {
  assert.strictEqual(
    result.status,
    0,
    `${label} 应正常退出（status=${result.status}）：\n${result.stdout}\n${result.stderr}`,
  );
  assertIsolated(result, label);
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-cli-isolation-app-'));
try {
  // 1. doctor：配置齐全的项目应返回 0，且 stderr 不出现隔离拦截信息
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ scripts: { 'rewrite-env': 'node main/dist/postbuild.js' } }),
  );
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src', 'export-app.tsx'), '');
  fs.writeFileSync(
    path.join(root, 'rspack.config.js'),
    "const { createSubAppRspackConfig } = require('@d-matrix/mf-preset');\nmodule.exports = createSubAppRspackConfig({ uniqueName: 'mfeCli', mfName: 'mfeCli', buildMode: 'remote' });\n",
  );
  const doctorResult = runCli(['doctor', root], root);
  assertSucceeded(doctorResult, 'doctor');

  // 2. sync:cert：只读 envFile/fromDir，不加载构建依赖
  const envFile = path.join(root, 'dev-certs.env');
  const fromDir = path.join(root, 'shared-certs');
  const targetRoot = path.join(root, 'target-app');
  fs.writeFileSync(envFile, 'LOCAL_DEV_HOSTS={"dev":"local.shared.test"}\n');
  fs.mkdirSync(fromDir);
  fs.writeFileSync(path.join(fromDir, 'local.shared.test.crt'), 'SHARED-CRT');
  fs.writeFileSync(path.join(fromDir, 'local.shared.test.key'), 'SHARED-KEY');
  fs.mkdirSync(targetRoot);
  const syncResult = runCli(
    ['sync:cert', '--env-file', envFile, '--from', fromDir, '--to', targetRoot],
    root,
  );
  assertSucceeded(syncResult, 'sync:cert');
  assert.strictEqual(
    fs.readFileSync(path.join(targetRoot, 'certs', 'local.shared.test.crt'), 'utf8'),
    'SHARED-CRT',
  );

  // 3. gen:cert 成功路径：生成证书，且不触发构建依赖加载
  const genRoot = path.join(root, 'gen-app');
  const genEnvFile = path.join(genRoot, 'dev-certs.env');
  const genOutDir = path.join(genRoot, 'certs');
  fs.mkdirSync(genRoot);
  fs.writeFileSync(genEnvFile, 'LOCAL_DEV_HOSTS={"dev":"local.gentest.test"}\n');
  const genSuccessResult = runCli(
    ['gen:cert', '--env-file', genEnvFile, '--out', genOutDir],
    genRoot,
  );
  assertSucceeded(genSuccessResult, 'gen:cert');
  assert.ok(fs.existsSync(path.join(genOutDir, 'local.gentest.test.crt')), '应生成 .crt');
  assert.ok(fs.existsSync(path.join(genOutDir, 'local.gentest.test.key')), '应生成 .key');

  // 4. gen:cert 失败路径：缺 LOCAL_DEV_HOSTS 时应在业务校验处失败，而不是加载构建依赖失败
  const genMissingRoot = path.join(root, 'gen-missing-app');
  fs.mkdirSync(genMissingRoot);
  fs.writeFileSync(path.join(genMissingRoot, '.env'), 'CONFIG_ENV=dev\n');
  const genMissingResult = runCli(['gen:cert', genMissingRoot], genMissingRoot);
  assert.notStrictEqual(genMissingResult.status, 0);
  assertIsolated(genMissingResult, 'gen:cert(缺 LOCAL_DEV_HOSTS)');
  assert.ok(
    genMissingResult.stderr.includes('LOCAL_DEV_HOSTS'),
    `gen:cert 应报业务错误而非依赖错误：\n${genMissingResult.stderr}`,
  );
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
