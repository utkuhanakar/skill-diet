import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  parseFrontmatter,
  estimateTokens,
  inventoryPlugin,
  summarize,
  disableCommands,
} from '../scripts/skill-diet.mjs';

test('parseFrontmatter reads single-line name and description', () => {
  const fm = parseFrontmatter('---\nname: docx\ndescription: Create Word documents.\n---\n# body');
  assert.deepEqual(fm, { name: 'docx', description: 'Create Word documents.' });
});

test('parseFrontmatter strips quotes', () => {
  const fm = parseFrontmatter('---\nname: "a"\ndescription: \'Use when x\'\n---\n');
  assert.deepEqual(fm, { name: 'a', description: 'Use when x' });
});

test('parseFrontmatter joins folded block descriptions', () => {
  const fm = parseFrontmatter('---\nname: b\ndescription: >\n  first line\n  second line\nlicense: MIT\n---\n');
  assert.deepEqual(fm, { name: 'b', description: 'first line second line' });
});

test('parseFrontmatter returns nulls without frontmatter', () => {
  assert.deepEqual(parseFrontmatter('# just markdown'), { name: null, description: null });
});

test('estimateTokens is ceil(chars / 4)', () => {
  assert.equal(estimateTokens(''), 0);
  assert.equal(estimateTokens('abcde'), 2);
});

test('inventoryPlugin lists every SKILL.md under a plugin dir', () => {
  const dir = mkdtempSync(join(tmpdir(), 'diet-'));
  for (const [n, d] of [['one', 'x'.repeat(40)], ['two', 'y'.repeat(8)]]) {
    mkdirSync(join(dir, 'skills', n), { recursive: true });
    writeFileSync(join(dir, 'skills', n, 'SKILL.md'), `---\nname: ${n}\ndescription: ${d}\n---\n`);
  }
  const skills = inventoryPlugin(dir).sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(skills, [
    { name: 'one', descTokens: 10 },
    { name: 'two', descTokens: 2 },
  ]);
});

test('inventoryPlugin of a missing dir is empty', () => {
  assert.deepEqual(inventoryPlugin(join(tmpdir(), 'does-not-exist-diet')), []);
});

test('summarize totals, sorts by tokens and finds duplicate skill names', () => {
  const s = summarize([
    { id: 'a@synced', scope: 'synced', skills: [{ name: 'pdf', descTokens: 30 }] },
    { id: 'b@synced', scope: 'synced', skills: [{ name: 'pdf', descTokens: 50 }, { name: 'x', descTokens: 20 }] },
  ]);
  assert.equal(s.totalSkills, 3);
  assert.equal(s.totalTokens, 100);
  assert.deepEqual(s.rows.map((r) => [r.id, r.skillCount, r.tokens]), [['b@synced', 2, 70], ['a@synced', 1, 30]]);
  assert.deepEqual(s.duplicates, [{ name: 'pdf', ids: ['a@synced', 'b@synced'] }]);
});

test('disableCommands emits one command per enabled plugin in the drop set', () => {
  const rows = [{ id: 'a@synced' }, { id: 'b@synced' }, { id: 'c@m' }];
  assert.deepEqual(disableCommands(rows, new Set(['a@synced', 'c@m', 'zzz@none'])), [
    'claude plugin disable a@synced',
    'claude plugin disable c@m',
  ]);
});

test('duplicates only count different plugins, not copies inside one plugin', () => {
  const s = summarize([
    { id: 'figma@synced', scope: 'synced', skills: [{ name: 'f', descTokens: 1 }, { name: 'f', descTokens: 1 }] },
  ]);
  assert.deepEqual(s.duplicates, []);
});

test('a SKILL.md without a name is named after its folder', () => {
  const dir = mkdtempSync(join(tmpdir(), 'diet-'));
  mkdirSync(join(dir, 'skills', 'seo-audit'), { recursive: true });
  writeFileSync(join(dir, 'skills', 'seo-audit', 'SKILL.md'), '---\ndescription: abcd\n---\n');
  assert.deepEqual(inventoryPlugin(dir), [{ name: 'seo-audit', descTokens: 1 }]);
});
