import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';

/**
 * The two ESLint runs. Each has its own config and its own suppressions file:
 * a suppressions file lists counts for every rule in it, and a run that does
 * not enable a rule counts zero violations of it, so sharing one file would
 * make each run report the other's entries as stale.
 */
export const LINT_PROFILES = {
  lint: {
    configFile: null,
    suppressionsFile: 'eslint-suppressions.json',
    pruneCommand: 'npm run lint:prune',
  },
  'lint:types': {
    configFile: 'eslint.types.config.mjs',
    suppressionsFile: 'eslint-suppressions.types.json',
    pruneCommand: 'npm run lint:types:prune',
  },
};
const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);

/**
 * Both runs allow no errors and no warnings: every rule is an error, and the
 * violations that existed when a rule was added are frozen in the profile's
 * suppressions file instead.
 */
export function assessLint(
  { errors, warnings, staleSuppressions = [] },
  { suppressionsFile, pruneCommand } = LINT_PROFILES.lint
) {
  const message = `ESLint errors: ${errors}; warnings: ${warnings}`;
  if (errors > 0 || warnings > 0) return { ok: false, message };

  if (staleSuppressions.length > 0) {
    const entries = staleSuppressions
      .map(({ file, rule, unused }) => `  ${file} ${rule} (${unused} unused)`)
      .join('\n');
    return {
      ok: false,
      message: `ESLint suppressions no longer needed. Run \`${pruneCommand}\` and commit ${suppressionsFile}:\n${entries}`,
    };
  }

  return { ok: true, message };
}

/** Every file Prettier covers must be formatted. */
export function assessFormat(unformattedFiles) {
  if (unformattedFiles.length === 0) {
    return { ok: true, message: 'Prettier: all files formatted' };
  }
  return {
    ok: false,
    message: `Prettier: ${unformattedFiles.length} unformatted file(s). Run \`npx prettier --write <file>\` on each and commit:\n${unformattedFiles.map(file => `  ${file}`).join('\n')}`,
  };
}

/**
 * Lists suppressions whose frozen count is higher than the violations the
 * file still has, counted per file and per rule as ESLint's own
 * SuppressionsService does. Like ESLint, only linted files are compared.
 */
export function findStaleSuppressions(results, suppressions, cwd) {
  const stale = [];

  for (const result of results) {
    const file = path
      .relative(cwd, result.filePath)
      .split(path.sep)
      .join(path.posix.sep);
    const fileSuppressions = suppressions[file];
    if (!fileSuppressions) continue;

    const counts = {};
    const countError = message => {
      if (message.severity === 2 && message.ruleId) {
        counts[message.ruleId] = (counts[message.ruleId] ?? 0) + 1;
      }
    };
    result.messages.forEach(countError);
    (result.suppressedMessages ?? [])
      .filter(message =>
        message.suppressions?.some(suppression => suppression.kind === 'file')
      )
      .forEach(countError);

    for (const [rule, { count }] of Object.entries(fileSuppressions)) {
      const unused = count - (counts[rule] ?? 0);
      if (unused > 0) stale.push({ file, rule, unused });
    }
  }

  return stale;
}

function readSuppressions(suppressionsFile) {
  const suppressionsPath = path.join(repositoryRoot, suppressionsFile);
  if (!fs.existsSync(suppressionsPath)) return {};
  return JSON.parse(fs.readFileSync(suppressionsPath, 'utf8'));
}

/** ESLint CLI arguments for one profile, relative to the repository root. */
export function eslintArguments({ configFile, suppressionsFile }) {
  return [
    '.',
    ...(configFile ? ['--config', configFile] : []),
    '--suppressions-location',
    suppressionsFile,
    '--format',
    'json',
    '--pass-on-unpruned-suppressions',
  ];
}

async function checkLint(profile) {
  // The ESLint CLI applies the suppressions file; the Node API does not.
  // Unused suppressions are listed by findStaleSuppressions instead of the
  // CLI's unlisted exit code 2.
  const eslintCli = path.join(
    repositoryRoot,
    'node_modules',
    'eslint',
    'bin',
    'eslint.js'
  );
  const result = spawnSync(
    process.execPath,
    [eslintCli, ...eslintArguments(profile)],
    { cwd: repositoryRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
  );

  if (result.error || (result.status !== 0 && result.status !== 1)) {
    throw result.error ?? new Error(result.stderr || 'ESLint failed to run');
  }

  const results = JSON.parse(result.stdout);
  const totals = results.reduce(
    (sum, file) => ({
      errors: sum.errors + file.errorCount,
      warnings: sum.warnings + file.warningCount,
    }),
    { errors: 0, warnings: 0 }
  );
  const assessment = assessLint(
    {
      ...totals,
      staleSuppressions: findStaleSuppressions(
        results,
        readSuppressions(profile.suppressionsFile),
        repositoryRoot
      ),
    },
    profile
  );

  console.log(assessment.message);
  if (!assessment.ok) {
    const eslint = new ESLint({
      cwd: repositoryRoot,
      overrideConfigFile: profile.configFile ?? undefined,
    });
    const formatter = await eslint.loadFormatter('stylish');
    console.error(formatter.format(results));
    process.exitCode = 1;
  }
}

function checkFormat() {
  const prettierCli = path.join(
    repositoryRoot,
    'node_modules',
    'prettier',
    'bin',
    'prettier.cjs'
  );
  const result = spawnSync(
    process.execPath,
    [prettierCli, '--list-different', '.'],
    {
      cwd: repositoryRoot,
      encoding: 'utf8',
    }
  );

  if (result.error || (result.status !== 0 && result.status !== 1)) {
    throw result.error ?? new Error(result.stderr || 'Prettier failed to run');
  }

  const assessment = assessFormat(
    result.stdout
      .split(/\r?\n/u)
      .map(line => line.trim())
      .filter(Boolean)
  );

  if (assessment.ok) {
    console.log(assessment.message);
  } else {
    console.error(assessment.message);
    process.exitCode = 1;
  }
}

const command = process.argv[2];

if (Object.hasOwn(LINT_PROFILES, command ?? '')) {
  await checkLint(LINT_PROFILES[command]);
} else if (command === 'format') {
  checkFormat();
} else if (command !== undefined) {
  throw new Error(`Unknown quality ratchet command: ${command}`);
}
