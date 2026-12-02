import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { deleteEntry, displayEntry, hostPackage, repoRoot, workspaceHost } from './pi-collection.mjs';

const testDir = join(repoRoot, 'test');
const fixture = join(testDir, 'fixtures/batch-parity.mjs');

const hosts = [
  ['collection', undefined],
  ['pi-delete pinned Pi', workspaceHost(deleteEntry)[1]],
  workspaceHost(displayEntry),
];

for (const [host, cli] of hosts) {
  test(`Batch draws the host's own list, cursor rule and hidden sessions (${host})`, { timeout: 120000 }, () => {
    // One process per host: the extension's host imports are bound to the host under test, and
    // nothing in it may read the developer's own profile.
    const result = spawnSync(process.execPath, [fixture], {
      cwd: repoRoot,
      env: { ...process.env, PI_PARITY_ROOT: repoRoot, PI_PARITY_HOST: hostPackage(cli) },
      encoding: 'utf8',
      timeout: 120000,
    });
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    const report = JSON.parse(result.stdout.trim().split('\n').at(-1));
    const { version } = JSON.parse(readFileSync(join(hostPackage(cli), 'package.json'), 'utf8'));
    assert.equal(report.host, version, 'the fixture must report the host it ran against');
    assert.equal(report.hiddenSessionListed, false, 'a session the picker hides must stay out of Batch');
    if (version === '1.7.0') {
      // The reported regressions: an edited query, and a mid-string one, both select the best match.
      assert.equal(report.editResetsToBestMatch, true, 'Pi 1.7.0 selects the best match after an edited query');
      assert.equal(report.midStringResetsToBestMatch, true, 'Pi 1.7.0 selects the best match after a mid-string edit');
    }
  });
}
