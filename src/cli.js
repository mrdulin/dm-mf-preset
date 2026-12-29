#!/usr/bin/env node
const path = require('path');
const { doctor } = require('./doctor');
const { generateDevCerts } = require('./gen-cert');
const { syncSharedCerts } = require('./sync-cert');

const USAGE = 'Usage: mf doctor [projectRoot] [--env-file <path> --from <dir> [--to <repo>...]] | mf gen:cert [projectRoot] [--env-file <path>] [--out <dir>] [--if-empty] | mf sync:cert --env-file <path> --from <dir> --to <repo>...';

// 无取值的布尔开关；其余 --key value 选项都需要取值。
const BOOLEAN_FLAGS = new Set(['if-empty']);

function parseArgs(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (BOOLEAN_FLAGS.has(key)) {
      flags[key] = true;
      continue;
    }
    const value = args[i + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`选项 --${key} 缺少取值`);
    }
    if (key === 'to') {
      if (!flags.to) flags.to = [];
      flags.to.push(value);
    } else {
      flags[key] = value;
    }
    i += 1;
  }
  return { positional, flags };
}

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

const [command, ...args] = process.argv.slice(2);
let parsed;
try {
  parsed = parseArgs(args);
} catch (error) {
  fail(`[mf] ${error.message}\n${USAGE}`, 2);
}

const { positional, flags } = parsed;

// Node 20.6+ 会把 --env-file 当作自身参数吞掉；此时从 execArgv 取回路径，保持 CLI 契约不变。
function nodeConsumedEnvFile() {
  const index = process.execArgv.indexOf('--env-file');
  if (index >= 0 && process.execArgv[index + 1]) return path.resolve(process.execArgv[index + 1]);
  const prefixed = process.execArgv.find((arg) => arg.startsWith('--env-file='));
  return prefixed ? path.resolve(prefixed.slice('--env-file='.length)) : undefined;
}

const envFile = flags['env-file'] || nodeConsumedEnvFile();

if (command === 'gen:cert') {
  try {
    generateDevCerts({
      root: positional[0] || process.cwd(),
      envFile,
      outDir: flags.out,
      ifEmpty: flags['if-empty'] === true,
    });
  } catch (error) {
    fail(`[gen:cert] ${error.message}`);
  }
  process.exit(0);
}

if (command === 'sync:cert') {
  try {
    const { results } = syncSharedCerts({
      envFile,
      fromDir: flags.from,
      toDirs: flags.to,
    });
    for (const result of results) {
      console.log(`[sync:cert] ${result.dir}: ${result.status}${result.detail ? ` (${result.detail})` : ''}`);
    }
    if (results.some((result) => result.status === 'error')) process.exit(1);
  } catch (error) {
    fail(`[sync:cert] ${error.message}`);
  }
  process.exit(0);
}

if (command === 'doctor') {
  try {
    const findings = doctor(positional[0] || process.cwd(), {
      envFile,
      fromDir: flags.from,
      toDirs: flags.to,
    });
    for (const finding of findings) {
      console.log(`[${finding.level.toUpperCase()}] ${finding.rule}${finding.detail ? ` ${finding.detail}` : ''}: ${finding.message}`);
    }
    process.exit(findings.some((finding) => finding.level === 'error') ? 1 : 0);
  } catch (error) {
    fail(`[doctor] ${error.message}`);
  }
}

fail(USAGE, 2);
