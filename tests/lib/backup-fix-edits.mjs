// The backup and restore repair of December 2026 changed www/index.html in the blocks listed in index-edits.json, nothing else.
// undoBackupFix() checks the exact new page, puts every block back (each must occur exactly once) and checks the exact old page,
// so the older guards can go on comparing with the page as it was before.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

export const BACKUP_FIX = JSON.parse(fs.readFileSync(new URL('../fixtures/backup-fix-2026-12/index-edits.json', import.meta.url), 'utf8'));
const pin = (text, want, what) => {
  const buf = Buffer.from(text, 'utf8');
  assert.equal(buf.length, want.bytes, what + ': size');
  assert.equal(createHash('sha256').update(buf).digest('hex'), want.sha256, what + ': sha256');
};

export function undoBackupFix(text) {
  pin(text, BACKUP_FIX.after, 'www/index.html');
  let old = text;
  for (const { now, was } of BACKUP_FIX.edits) {
    assert.equal(old.split(now).length - 1, 1, 'a changed block occurs exactly once: ' + now.slice(0, 80));
    old = old.replace(now, () => was);
  }
  pin(old, BACKUP_FIX.before, 'www/index.html without the backup repair');
  return old;
}
