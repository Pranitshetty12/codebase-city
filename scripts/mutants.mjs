// Breaks five critical rules one at a time and checks that a test notices each.
// node scripts/mutants.mjs [containers]  With "containers" it also runs the one that needs Docker.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const MUTANTS = [
  { rule: 'controls are never skipped', file: 'packages/replayer/src/confirm.ts', from: 'control: agree,', to: 'control: true,', tests: ['packages/replayer/test/replay.test.ts'] },
  { rule: 'no signal is never called good', file: 'packages/correlator/src/labels.ts', from: "return input.requests > 0 ? 'active' : 'no-signal';", to: "return 'active';", tests: ['packages/correlator/test/map.test.ts'] },
  { rule: 'unmapped spans never count as placed', file: 'packages/correlator/src/map.ts', from: '      report.unmapped++;', to: '      report.observed++;', tests: ['packages/correlator/test/map.test.ts'] },
  { rule: 'redaction is never skipped', file: 'packages/collector/src/receiver.ts', from: 'store.add(spans.map((span) => redactor.redact(span)));', to: 'store.add(spans);', tests: ['packages/collector/test/collector.test.ts'] },
  { rule: 'cleanup is never skipped', file: 'packages/replayer/src/sandbox.ts', from: '    await removeRun(this.run);\n    live.delete', to: '    live.delete', tests: ['packages/replayer/test/sandbox.container.test.ts'], containers: true },
];
const withContainers = process.argv.includes('containers');
let missed = 0;
for (const mutant of MUTANTS) {
  if (mutant.containers && !withContainers) {
    console.log(`not run here (needs Docker): ${mutant.rule}`);
    continue;
  }
  const original = readFileSync(mutant.file, 'utf8');
  if (original.split(mutant.from).length !== 2) throw new Error(`${mutant.rule}: the code to break was not found exactly once`);
  const run = () => spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--project', mutant.containers ? 'container' : 'unit', ...mutant.tests], { encoding: 'utf8', timeout: 400_000 });
  if (run().status !== 0) throw new Error(`${mutant.rule}: the tests fail before anything is broken`);
  try {
    writeFileSync(mutant.file, original.replace(mutant.from, () => mutant.to));
    const caught = run().status !== 0;
    console.log(`${caught ? 'caught' : 'MISSED'}: ${mutant.rule}`);
    if (!caught) missed++;
  } finally {
    writeFileSync(mutant.file, original);
  }
}
process.exit(missed === 0 ? 0 : 1);
