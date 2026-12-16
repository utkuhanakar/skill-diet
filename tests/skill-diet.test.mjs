import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  parseFrontmatter,
  estimateTokens,
  inventoryPlugin,
  parseDetails,
  summarize,
  disableCommands,
  readDropList,
} from '../scripts/skill-diet.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'diet-'));
const write = (dir, rel, text) => {
  const p = join(dir, rel);
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, text);
};

test('parseFrontmatter reads name, description and when_to_use', () => {
  const fm = parseFrontmatter('---\nname: docx\ndescription: Create Word documents.\nwhen_to_use: For .docx\n---\n# body');
  assert.deepEqual(fm, { name: 'docx', description: 'Create Word documents.', whenToUse: 'For .docx' });
});

test('parseFrontmatter strips quotes', () => {
  const fm = parseFrontmatter('---\nname: "a"\ndescription: \'Use when x\'\n---\n');
  assert.deepEqual(fm, { name: 'a', description: 'Use when x', whenToUse: null });
});

test('parseFrontmatter joins folded block descriptions', () => {
  const fm = parseFrontmatter('---\nname: b\ndescription: >\n  first line\n  second line\nlicense: MIT\n---\n');
  assert.equal(fm.description, 'first line second line');
});

test('parseFrontmatter returns nulls without frontmatter', () => {
  assert.deepEqual(parseFrontmatter('# just markdown'), { name: null, description: null, whenToUse: null });
});

test('estimateTokens is ceil(chars / 4)', () => {
  assert.equal(estimateTokens(''), 0);
  assert.equal(estimateTokens('abcde'), 2);
});

test('inventoryPlugin finds skills, agents and commands and counts name + description + when_to_use', () => {
  const dir = tmp();
  write(dir, 'skills/one/SKILL.md', `---\nname: one\ndescription: ${'x'.repeat(37)}\n---\n`);
  write(dir, 'skills/two/SKILL.md', `---\nname: two\ndescription: abcd\nwhen_to_use: efgh\n---\n`);
  write(dir, 'agents/reviewer.md', '---\nname: reviewer\ndescription: Reviews code\n---\n');
  write(dir, 'commands/ship.md', '---\ndescription: Ship it\n---\n');
  write(dir, 'skills/one/references/notes.md', '---\ndescription: not a component\n---\n');
  const items = inventoryPlugin(dir).sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(items, [
    { kind: 'skill', name: 'one', tokens: 10 },
    { kind: 'agent', name: 'reviewer', tokens: 5 },
    { kind: 'command', name: 'ship', tokens: 3 },
    { kind: 'skill', name: 'two', tokens: 3 },
  ]);
});

test('inventoryPlugin of a missing dir is empty', () => {
  assert.deepEqual(inventoryPlugin(join(tmpdir(), 'does-not-exist-diet')), []);
});

test('a SKILL.md without a name is named after its folder', () => {
  const dir = tmp();
  write(dir, 'skills/seo-audit/SKILL.md', '---\ndescription: abcd\n---\n');
  assert.deepEqual(inventoryPlugin(dir), [{ kind: 'skill', name: 'seo-audit', tokens: 4 }]);
});

test('parseDetails reads the always-on figure and MCP server count', () => {
  const text = [
    'plugin-dev 0.1.2',
    'Component inventory',
    '  Skills (8)  a, b',
    '  MCP servers (35)  x, y  (tool schemas resolved at runtime; not counted)',
    'Projected token cost',
    '  Always-on:   ~1,704 tok   added to every session',
  ].join('\n');
  assert.deepEqual(parseDetails(text), { alwaysOn: 1704, mcpServers: 35 });
  assert.equal(parseDetails('  Always-on:   ~2.3k tok').alwaysOn, 2300);
  assert.equal(parseDetails('  Always-on:   < 20 tok').alwaysOn, 20);
  assert.deepEqual(parseDetails('unknown command'), { alwaysOn: null, mcpServers: 0 });
});

test('summarize prefers Claude Code figures, falls back to estimates, sorts and finds duplicates', () => {
  const s = summarize([
    { id: 'a@synced', scope: 'synced', alwaysOn: null, components: [{ kind: 'skill', name: 'pdf', tokens: 30 }] },
    {
      id: 'b@synced',
      scope: 'synced',
      alwaysOn: 90,
      mcpServers: 2,
      components: [
        { kind: 'skill', name: 'pdf', tokens: 50 },
        { kind: 'command', name: 'x', tokens: 20 },
        { kind: 'agent', name: 'pdf', tokens: 9 },
      ],
    },
  ]);
  assert.equal(s.totalSkills, 3);
  assert.equal(s.totalAgents, 1);
  assert.equal(s.totalTokens, 120);
  assert.equal(s.anyEstimated, true);
  assert.deepEqual(
    s.rows.map((r) => [r.id, r.skills, r.agents, r.mcpServers, r.tokens, r.estimated]),
    [
      ['b@synced', 2, 1, 2, 90, false],
      ['a@synced', 1, 0, 0, 30, true],
    ],
  );
  assert.deepEqual(s.duplicates, [{ name: 'pdf', ids: ['a@synced', 'b@synced'] }]);
});

test('duplicates only count different plugins, not copies inside one plugin', () => {
  const s = summarize([
    { id: 'figma@synced', components: [{ kind: 'skill', name: 'f', tokens: 1 }, { kind: 'skill', name: 'f', tokens: 1 }] },
  ]);
  assert.deepEqual(s.duplicates, []);
});

test('disableCommands emits one command per enabled plugin in the drop set and skips odd ids', () => {
  const rows = [{ id: 'a@synced' }, { id: 'b@synced' }, { id: 'c@m' }, { id: 'x; rm -rf ~' }];
  assert.deepEqual(disableCommands(rows, new Set(['a@synced', 'c@m', 'zzz@none', 'x; rm -rf ~'])), [
    'claude plugin disable a@synced',
    'claude plugin disable c@m',
  ]);
});

test('readDropList checks its argument and shape', () => {
  const dir = tmp();
  write(dir, 'ok.json', '{"drop": ["a@m"]}');
  write(dir, 'bad.json', '{"plugins": []}');
  assert.deepEqual([...readDropList(join(dir, 'ok.json'))], ['a@m']);
  assert.throws(() => readDropList(undefined), /needs a file/);
  assert.throws(() => readDropList('--apply'), /needs a file/);
  assert.throws(() => readDropList(join(dir, 'bad.json')), /must look like/);
});
