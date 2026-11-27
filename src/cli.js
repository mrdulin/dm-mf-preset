#!/usr/bin/env node
const { doctor } = require('./doctor');

const [command, ...args] = process.argv.slice(2);

if (command !== 'doctor') {
  console.error('Usage: mf doctor [projectRoot]');
  process.exit(2);
}

const findings = doctor(args[0] || process.cwd());
for (const finding of findings) {
  console.log(`[${finding.level.toUpperCase()}] ${finding.rule}${finding.detail ? ` ${finding.detail}` : ''}: ${finding.message}`);
}
process.exit(findings.some((finding) => finding.level === 'error') ? 1 : 0);
