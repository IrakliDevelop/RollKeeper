#!/usr/bin/env node
// CI gate for knip (unused files and dependencies). Config: knip.jsonc.
//
//   npm run knip:ci         fail on any dependency issue, or on an unused
//                           file that is not in the baseline, or on a
//                           baseline entry that is no longer unused
//   npm run knip:baseline   rewrite the baseline from the current report
//
// Dependency issues (unused, unlisted, unresolved imports, unlisted binaries)
// have no baseline: there are none today, so any one fails. Unused exports
// and types are not checked here; `npm run knip` shows them.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const KNIP_GATE_ISSUE_TYPES =
  'files,dependencies,unlisted,binaries,unresolved';
const BASELINE_FILE = 'scripts/knip-baseline.json';
const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);

/**
 * Splits knip's JSON report into unused files and every other issue.
 * Each issue type is an array per file; `files` lists the file itself.
 */
export function parseKnipReport(report) {
  const files = new Set();
  const issues = [];

  for (const entry of report.issues ?? []) {
    for (const [type, items] of Object.entries(entry)) {
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (type === 'files') files.add(toPosix(item.name ?? entry.file));
        else issues.push({ type, file: toPosix(entry.file), name: item.name });
      }
    }
  }

  return { files: [...files].sort(), issues };
}

export function assessKnipReport({ files, issues }, baselineFiles) {
  const baseline = new Set(baselineFiles);
  const current = new Set(files);
  const newFiles = files.filter(file => !baseline.has(file));
  const staleFiles = [...baseline].filter(file => !current.has(file)).sort();
  const problems = [];

  if (issues.length > 0) {
    const lines = issues.map(
      ({ type, file, name }) => `  ${type}: ${name} (${file})`
    );
    problems.push(`Dependency issues:\n${lines.join('\n')}`);
  }
  if (newFiles.length > 0) {
    problems.push(
      `Unused files not in ${BASELINE_FILE}. Import them, delete them, or teach knip.jsonc about a real entry point:\n${list(newFiles)}`
    );
  }
  if (staleFiles.length > 0) {
    problems.push(
      `${BASELINE_FILE} lists files that are no longer unused (or no longer exist). Remove them from the baseline, or run \`npm run knip:baseline\`:\n${list(staleFiles)}`
    );
  }

  const summary = `knip: ${files.length} unused files (${baseline.size} in baseline), ${issues.length} dependency issues`;
  return {
    ok: problems.length === 0,
    message: [summary, ...problems].join('\n\n'),
  };
}

function list(files) {
  return files.map(file => `  ${file}`).join('\n');
}

function toPosix(file) {
  return file.split(path.sep).join('/');
}

function runKnip() {
  const knipCli = path.join(
    repositoryRoot,
    'node_modules',
    'knip',
    'bin',
    'knip.js'
  );
  const result = spawnSync(
    process.execPath,
    [
      knipCli,
      '--include',
      KNIP_GATE_ISSUE_TYPES,
      '--reporter',
      'json',
      '--no-progress',
      '--no-config-hints',
      '--no-exit-code',
    ],
    { cwd: repositoryRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );

  if (result.error || result.status !== 0) {
    throw result.error ?? new Error(result.stderr || 'knip failed to run');
  }
  return parseKnipReport(JSON.parse(result.stdout));
}

function readBaseline() {
  const file = path.join(repositoryRoot, BASELINE_FILE);
  return JSON.parse(fs.readFileSync(file, 'utf8')).files;
}

function writeBaseline(files) {
  const file = path.join(repositoryRoot, BASELINE_FILE);
  fs.writeFileSync(file, `${JSON.stringify({ files }, null, 2)}\n`);
  console.log(`Wrote ${files.length} unused files to ${BASELINE_FILE}`);
}

const command = process.argv[2];

if (command === 'check') {
  const assessment = assessKnipReport(runKnip(), readBaseline());
  if (assessment.ok) console.log(assessment.message);
  else {
    console.error(assessment.message);
    process.exitCode = 1;
  }
} else if (command === 'update') {
  writeBaseline(runKnip().files);
} else if (command !== undefined) {
  throw new Error(`Unknown knip gate command: ${command}`);
}
