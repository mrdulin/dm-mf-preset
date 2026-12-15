const fs = require('fs');
const path = require('path');

const { DEFAULT_SHARED } = require('./create-mf-rspack-config');
const { readSharedCertBytes, findCertDrift } = require('./shared-certs');

const RULE_DEFS = {
  'CONFIG-PLUGIN': {
    level: 'error',
    message: '未找到可用的 Module Federation 插件：走工厂时由 preset 自持，直接构造 ModuleFederationPlugin 时需应用安装 @module-federation/enhanced/rspack',
  },
  'CONFIG-ASYNC-ENTRY': { level: 'error', message: 'experiments.asyncStartup 必须在 MF 插件内开启' },
  'CONFIG-EXPOSES-KEY': { level: 'error', message: 'exposes key 必须以 ./ 开头' },
  'CONFIG-EXPOSES-PATH': { level: 'error', message: 'exposes 路径不存在或扩展名不匹配' },
  'SHARED-EXTERNALS-CONFLICT': { level: 'error', message: '同一库不能同时出现在 shared 与 externals' },
  'SHARED-TRANSFORM-IMPORT': { level: 'warning', message: '自动 import 改写时裸键 shared 会失效，需使用前缀键（如 antd/es/）' },
  'DEV-SERVER-PROXY': { level: 'warning', message: '线上 host 经 MF DevTools 代理需要 CORS/allowedHosts' },
  'POSTBUILD-ENV': { level: 'warning', message: '发布需显式传 env=<env>，并验证 HTML 与 bundle 环境字面量' },
  'CERT-SHARED-DRIFT': { level: 'error', message: '应用证书与共享证书不一致：缺失、多余或内容不同都需重新分发' },
};

const PRESET_SHARED_BLOCK = Object.keys(DEFAULT_SHARED)
  .map((name) => `${JSON.stringify(name)}: {}`)
  .join(',\n');

function findConfigFile(root) {
  for (const name of ['rspack.config.js', 'rspack.config.ts']) {
    const file = path.join(root, name);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

function objectBlockFrom(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    if (text[i] === '}' && --depth === 0) return text.slice(start + 1, i);
  }
  return text.slice(start + 1);
}

function extractObjectBlock(text, key) {
  const match = new RegExp(key + '\\s*:\\s*\\{').exec(text);
  if (!match) return null;
  return objectBlockFrom(text, match.index + match[0].length - 1);
}

function extractVariableObjectBlock(text, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp('\\b(?:const|let|var)\\s+' + escaped + '\\s*=\\s*\\{').exec(text);
  if (!match) return null;
  return objectBlockFrom(text, match.index + match[0].length - 1);
}

function quotedNames(block) {
  if (!block) return [];
  const names = [];
  const re = /(?:['"]([^'"]+)['"]|([A-Za-z_$][\w$-]*))\s*:/g;
  let match;
  while ((match = re.exec(block)) !== null) names.push(match[1] || match[2]);
  return names;
}

function checkExposes(blocks, root) {
  const results = [];
  for (const block of blocks) {
    const exposes = extractObjectBlock(block, 'exposes');
    if (!exposes) continue;
    const pairs = /['"]([^'"]+)['"]\s*:\s*['"]([^'"]+)['"]/g;
    let match;
    while ((match = pairs.exec(exposes)) !== null) {
      const sourcePath = match[2];
      const base = path.resolve(root, sourcePath);
      const candidates = [base, base + '.ts', base + '.tsx', base + '.js', base + '.jsx'];
      if (!candidates.some((file) => fs.existsSync(file))) {
        results.push({ rule: 'CONFIG-EXPOSES-PATH', detail: sourcePath });
      }
    }
    if (quotedNames(exposes).some((key) => !key.startsWith('./'))) {
      results.push({ rule: 'CONFIG-EXPOSES-KEY' });
    }
  }
  return results;
}

function mfConfigBlocks(text) {
  const markers = [
    'new ModuleFederationPlugin',
    'new rspack.container.ModuleFederationPluginV1',
    'createMFRspackConfig',
    'createSubAppRspackConfig',
  ];
  const blocks = [];
  for (const marker of markers) {
    let from = 0;
    while (true) {
      const markerIndex = text.indexOf(marker, from);
      if (markerIndex < 0) break;
      const start = text.indexOf('{', markerIndex);
      if (start < 0) break;
      blocks.push(objectBlockFrom(text, start));
      from = markerIndex + marker.length;
    }
  }
  return blocks;
}

function readPackageHierarchy(projectRoot) {
  const merged = { dependencies: {}, devDependencies: {}, scripts: {} };
  let current = projectRoot;
  for (let level = 0; level < 3; level += 1) {
    const file = path.join(current, 'package.json');
    if (!fs.existsSync(file)) {
      current = path.dirname(current);
      continue;
    }
    try {
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
      merged.dependencies = Object.assign({}, merged.dependencies, pkg.dependencies);
      merged.devDependencies = Object.assign({}, merged.devDependencies, pkg.devDependencies);
      if (level === 0) merged.scripts = pkg.scripts || {};
    } catch (error) {
      if (level === 0) throw error;
    }
    current = path.dirname(current);
  }
  return merged;
}

function checkSharedCerts({ envFile, fromDir, toDirs }, push) {
  let shared;
  try {
    shared = readSharedCertBytes(envFile, fromDir, 'doctor');
  } catch (error) {
    push('CERT-SHARED-DRIFT', `${error.message}（需检查共享配置或重新生成共享证书）`);
    return;
  }
  const { files, sourceBytes } = shared;

  for (const toDir of toDirs) {
    const appRoot = path.resolve(toDir);
    const target = path.join(appRoot, 'certs');
    const { extra, problems } = findCertDrift(target, files, sourceBytes);
    if (extra.length > 0) {
      push('CERT-SHARED-DRIFT', `${appRoot}: 多余证书 ${extra.join(', ')}`);
    }
    if (problems.length > 0) push('CERT-SHARED-DRIFT', `${appRoot}: ${problems.map((problem) => problem.message).join('; ')}`);
  }
}

function doctor(root, options = {}) {
  const projectRoot = path.resolve(root || process.cwd());
  const findings = [];
  const push = (rule, detail) => findings.push(Object.assign({ rule, detail }, RULE_DEFS[rule]));

  if (options.envFile && options.fromDir) {
    const toDirs = options.toDirs && options.toDirs.length > 0
      ? options.toDirs
      : [projectRoot];
    checkSharedCerts({ envFile: options.envFile, fromDir: options.fromDir, toDirs }, push);
  }

  let pkg;
  try {
    pkg = readPackageHierarchy(projectRoot);
  } catch (error) {
    findings.push({ rule: 'PACKAGE-JSON', level: 'error', message: '无法解析 package.json', detail: error.message });
    pkg = { dependencies: {}, devDependencies: {}, scripts: {} };
  }

  const deps = Object.assign({}, pkg.dependencies, pkg.devDependencies);

  const configFile = findConfigFile(projectRoot);
  if (!configFile) {
    findings.push({ rule: 'CONFIG-FILE', level: 'error', message: '未找到 rspack.config.js/ts' });
    return findings;
  }
  const text = fs.readFileSync(configFile, 'utf8');
  const blocks = mfConfigBlocks(text);
  if (blocks.length === 0) {
    push('CONFIG-PLUGIN');
    return findings;
  }

  const usesPreset = /create(?:MF|SubApp)RspackConfig/.test(text);
  // 插件包由 preset 自持：走工厂的项目不需要自己安装，只有绕过工厂、直接 import 或构造
  // ModuleFederationPlugin 的配置才必须由应用侧安装——那份 import 由应用的构建解析。
  const needsOwnPluginPackage =
    !usesPreset && /@module-federation\/enhanced|new\s+ModuleFederationPlugin|ModuleFederationPluginV1/.test(text);
  if (needsOwnPluginPackage && !deps['@module-federation/enhanced']) push('CONFIG-PLUGIN');
  const combined = blocks.join('\n');
  const hasExposes = blocks.some((block) => extractObjectBlock(block, 'exposes'));

  if (!usesPreset && !/asyncStartup\s*:\s*true/.test(combined)) push('CONFIG-ASYNC-ENTRY');
  if (!usesPreset && hasExposes && !/manifest\s*:\s*true/.test(combined)) {
    findings.push({ rule: 'CONFIG-MANIFEST', level: 'warning', message: 'manifest 未开启' });
  }

  for (const finding of checkExposes(blocks, projectRoot)) {
    push(finding.rule, finding.detail);
  }

  const inlineShared = blocks.map((block) => extractObjectBlock(block, 'shared')).find(Boolean);
  const sharedBlock = inlineShared
    || extractVariableObjectBlock(text, 'sharedDependencies')
    || (usesPreset ? PRESET_SHARED_BLOCK : null);
  const sharedNames = quotedNames(sharedBlock);
  const externals = quotedNames(extractObjectBlock(text, 'externals'));
  const conflicts = sharedNames.filter((name) => externals.includes(name));
  if (conflicts.length > 0) push('SHARED-EXTERNALS-CONFLICT', conflicts.join(', '));

  const autoImportActive = /transformImport\s*:\s*true|babel-plugin-import|rspackExperiments\s*:[\s\S]*?import\s*:/.test(text);
  if (autoImportActive && sharedNames.includes('antd') && !sharedNames.some((name) => name.startsWith('antd/'))) {
    push('SHARED-TRANSFORM-IMPORT', 'antd');
  }

  if (hasExposes && !usesPreset && (!/allowedHosts\s*:/.test(text) || !/Access-Control-Allow-Origin/.test(text))) {
    push('DEV-SERVER-PROXY');
  }
  if (!pkg.scripts || !pkg.scripts['rewrite-env']) push('POSTBUILD-ENV');

  return findings;
}

module.exports = { doctor, RULE_DEFS };
