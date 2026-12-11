#!/usr/bin/env node
// skill-diet — measure what your Claude Code plugins cost in the skill listing, then prune them.
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const unquote = (s) => s.trim().replace(/^(["'])(.*)\1$/, '$2');

/** `name` and `description` from YAML frontmatter; folded/literal block descriptions are joined with spaces. */
export function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return { name: null, description: null };
  const lines = m[1].split(/\r?\n/);
  const field = (key) => {
    const i = lines.findIndex((l) => l.startsWith(`${key}:`));
    if (i < 0) return null;
    const rest = lines[i].slice(key.length + 1).trim();
    if (!/^[>|][+-]?$/.test(rest)) return unquote(rest);
    const block = [];
    for (const l of lines.slice(i + 1)) {
      if (!/^\s+/.test(l)) break;
      block.push(l.trim());
    }
    return block.join(' ');
  };
  return { name: field('name'), description: field('description') };
}

/** Rough token estimate used by most tokenizers for English prose. */
export const estimateTokens = (text) => Math.ceil(text.length / 4);

/** Every SKILL.md under `dir` as { name, descTokens }; unreadable files and a missing dir are skipped. */
export function inventoryPlugin(dir, depth = 0) {
  if (depth > 6 || !existsSync(dir)) return [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return inventoryPlugin(p, depth + 1);
    if (e.name !== 'SKILL.md') return [];
    try {
      const { name, description } = parseFrontmatter(readFileSync(p, 'utf8'));
      return [{ name: name ?? basename(dir), descTokens: estimateTokens(description ?? '') }];
    } catch {
      return [];
    }
  });
}

/** Totals, per-plugin rows sorted by token cost, and skill names that appear in more than one plugin. */
export function summarize(plugins) {
  const rows = plugins
    .map((p) => ({
      id: p.id,
      scope: p.scope,
      skillCount: p.skills.length,
      tokens: p.skills.reduce((n, s) => n + s.descTokens, 0),
    }))
    .sort((a, b) => b.tokens - a.tokens);
  const owners = new Map();
  for (const p of plugins) for (const s of p.skills) owners.set(s.name, (owners.get(s.name) ?? new Set()).add(p.id));
  const duplicates = [...owners]
    .filter(([, ids]) => ids.size > 1)
    .map(([name, ids]) => ({ name, ids: [...ids].sort() }));
  return {
    totalSkills: rows.reduce((n, r) => n + r.skillCount, 0),
    totalTokens: rows.reduce((n, r) => n + r.tokens, 0),
    rows,
    duplicates,
  };
}

/** `claude plugin disable <id>` for each listed plugin whose id is in `dropIds`. */
export const disableCommands = (rows, dropIds) =>
  rows.filter((r) => dropIds.has(r.id)).map((r) => `claude plugin disable ${r.id}`);

/** Enabled plugins on this machine with their skills. */
export function livePlugins() {
  const list = JSON.parse(execSync('claude plugin list --json', { encoding: 'utf8' }));
  return list
    .filter((p) => p.enabled)
    .map((p) => ({ id: p.id, scope: p.scope, skills: inventoryPlugin(p.installPath) }));
}

function main(argv) {
  const flag = (f) => argv.includes(f);
  const dropFile = argv[argv.indexOf('--drop') + 1];
  const summary = summarize(livePlugins());
  const drop = flag('--drop') ? new Set(JSON.parse(readFileSync(dropFile, 'utf8')).drop) : new Set();
  const commands = disableCommands(summary.rows, drop);
  const saved = summary.rows.filter((r) => drop.has(r.id)).reduce((n, r) => n + r.tokens, 0);

  if (flag('--json')) {
    console.log(JSON.stringify({ ...summary, drop: [...drop], commands, savedTokens: saved }, null, 2));
  } else {
    console.log(`${summary.rows.length} enabled plugins · ${summary.totalSkills} skills · ~${summary.totalTokens} description tokens\n`);
    for (const r of summary.rows) {
      const mark = drop.has(r.id) ? '✂' : ' ';
      console.log(`${mark} ${String(r.tokens).padStart(6)}  ${String(r.skillCount).padStart(3)} skills  ${r.id}`);
    }
    if (summary.duplicates.length) {
      console.log(`\nDuplicate skill names: ${summary.duplicates.map((d) => `${d.name} (${d.ids.join(', ')})`).join('; ')}`);
    }
    if (drop.size) console.log(`\nDropping ${commands.length} plugins saves ~${saved} tokens (${Math.round((100 * saved) / (summary.totalTokens || 1))}%).`);
  }
  if (flag('--apply')) {
    for (const c of commands) {
      console.log(`$ ${c}`);
      execSync(c, { stdio: 'inherit' });
    }
  } else if (commands.length && !flag('--json')) {
    console.log('Dry run. Re-run with --apply to disable them (undo: claude plugin enable <id>).');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2));
