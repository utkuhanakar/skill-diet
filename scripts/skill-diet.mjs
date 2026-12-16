#!/usr/bin/env node
// skill-diet — one ranked list of what every enabled Claude Code plugin adds to each session, then a
// reversible bulk disable of the ones you choose.
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const unquote = (s) => s.trim().replace(/^(["'])(.*)\1$/, '$2');

/** `name`, `description` and `when_to_use` from YAML frontmatter; block scalars are joined with spaces. */
export function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return { name: null, description: null, whenToUse: null };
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
  return { name: field('name'), description: field('description'), whenToUse: field('when_to_use') };
}

/** Rough token estimate (~4 characters per token for English prose). */
export const estimateTokens = (text) => Math.ceil(text.length / 4);

/** What one listed component costs: its name, description and when_to_use. */
const entryTokens = (fm, fallbackName) => {
  const name = fm.name ?? fallbackName;
  return { name, tokens: estimateTokens(`${name}${fm.description ?? ''}${fm.whenToUse ?? ''}`) };
};

const readMd = (p) => {
  try {
    return parseFrontmatter(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
};

/**
 * Every skill (`SKILL.md`), agent (`agents/*.md`) and command (`commands/*.md`) under a plugin dir,
 * as { kind, name, tokens }. Unreadable files and a missing dir are skipped.
 */
export function inventoryPlugin(dir, depth = 0, parent = '') {
  if (depth > 6 || !existsSync(dir)) return [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return inventoryPlugin(p, depth + 1, e.name);
    if (e.name === 'SKILL.md') {
      const fm = readMd(p);
      return fm ? [{ kind: 'skill', ...entryTokens(fm, basename(dir)) }] : [];
    }
    if (e.name.endsWith('.md') && (parent === 'agents' || parent === 'commands')) {
      const fm = readMd(p);
      const kind = parent === 'agents' ? 'agent' : 'command';
      return fm ? [{ kind, ...entryTokens(fm, e.name.slice(0, -3)) }] : [];
    }
    return [];
  });
}

const toNumber = (s) => {
  const m = s.replace(/,/g, '').match(/([\d.]+)\s*(k?)/i);
  if (!m) return null;
  return Math.round(parseFloat(m[1]) * (m[2] ? 1000 : 1));
};

/** The always-on token figure and MCP server count from `claude plugin details <id>` output. */
export function parseDetails(text) {
  const always = text.match(/Always-on:\s*(<\s*)?~?\s*([\d.,]+\s*k?)/i);
  const mcp = text.match(/MCP servers \((\d+)\)/);
  return {
    alwaysOn: always ? toNumber(always[2]) : null,
    mcpServers: mcp ? Number(mcp[1]) : 0,
  };
}

/**
 * Per-plugin rows sorted by always-on cost, totals, and skill/command names that appear in more than
 * one plugin. A plugin's cost is Claude Code's own figure when known, otherwise this script's estimate.
 */
export function summarize(plugins) {
  const rows = plugins
    .map((p) => {
      const count = (kind) => p.components.filter((c) => c.kind === kind).length;
      const estimate = p.components.reduce((n, c) => n + c.tokens, 0);
      return {
        id: p.id,
        scope: p.scope,
        skills: count('skill') + count('command'),
        agents: count('agent'),
        mcpServers: p.mcpServers ?? 0,
        tokens: p.alwaysOn ?? estimate,
        estimated: p.alwaysOn == null,
      };
    })
    .sort((a, b) => b.tokens - a.tokens);
  const owners = new Map();
  for (const p of plugins) {
    for (const c of p.components) {
      if (c.kind === 'agent') continue;
      owners.set(c.name, (owners.get(c.name) ?? new Set()).add(p.id));
    }
  }
  const duplicates = [...owners]
    .filter(([, ids]) => ids.size > 1)
    .map(([name, ids]) => ({ name, ids: [...ids].sort() }));
  return {
    totalSkills: rows.reduce((n, r) => n + r.skills, 0),
    totalAgents: rows.reduce((n, r) => n + r.agents, 0),
    totalTokens: rows.reduce((n, r) => n + r.tokens, 0),
    anyEstimated: rows.some((r) => r.estimated),
    rows,
    duplicates,
  };
}

const SAFE_ID = /^[\w.@:/-]+$/;

/** `claude plugin disable <id>` for each listed plugin whose id is in `dropIds`. */
export const disableCommands = (rows, dropIds) =>
  rows.filter((r) => dropIds.has(r.id) && SAFE_ID.test(r.id)).map((r) => `claude plugin disable ${r.id}`);

/** Claude Code's own always-on figure for one plugin, or nulls if this CLI version can't tell. */
function pluginDetails(id) {
  if (!SAFE_ID.test(id)) return { alwaysOn: null, mcpServers: 0 };
  try {
    const out = execSync(`claude plugin details ${id}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return parseDetails(out);
  } catch {
    return { alwaysOn: null, mcpServers: 0 };
  }
}

/** Enabled plugins on this machine with their components and Claude Code's cost figure. */
export function livePlugins() {
  const list = JSON.parse(execSync('claude plugin list --json', { encoding: 'utf8' }));
  return list
    .filter((p) => p.enabled)
    .map((p) => ({ id: p.id, scope: p.scope, components: inventoryPlugin(p.installPath), ...pluginDetails(p.id) }));
}

/** The plugin ids in a `{"drop": [...]}` file. */
export function readDropList(file) {
  if (!file || file.startsWith('--')) throw new Error('--drop needs a file, e.g. --drop drop.json');
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(parsed.drop)) throw new Error(`${file} must look like {"drop": ["plugin@marketplace"]}`);
  return new Set(parsed.drop);
}

function main(argv) {
  const flag = (f) => argv.includes(f);
  const drop = flag('--drop') ? readDropList(argv[argv.indexOf('--drop') + 1]) : new Set();
  const summary = summarize(livePlugins());
  const commands = disableCommands(summary.rows, drop);
  const saved = summary.rows.filter((r) => drop.has(r.id)).reduce((n, r) => n + r.tokens, 0);
  const unknown = [...drop].filter((id) => !summary.rows.some((r) => r.id === id));

  if (flag('--json')) {
    console.log(JSON.stringify({ ...summary, drop: [...drop], unknown, commands, savedTokens: saved }, null, 2));
  } else {
    console.log(
      `${summary.rows.length} enabled plugins · ${summary.totalSkills} skills · ${summary.totalAgents} agents · ` +
        `~${summary.totalTokens} always-on tokens\n`,
    );
    console.log('   tokens  skills  agents  mcp  plugin');
    for (const r of summary.rows) {
      const mark = drop.has(r.id) ? '✂' : ' ';
      const est = r.estimated ? '≈' : ' ';
      console.log(
        `${mark}${est}${String(r.tokens).padStart(6)}  ${String(r.skills).padStart(6)}  ${String(r.agents).padStart(6)}  ` +
          `${String(r.mcpServers).padStart(3)}  ${r.id}`,
      );
    }
    if (summary.anyEstimated) console.log('\n≈ = estimated by skill-diet (this Claude Code version gave no figure).');
    console.log('MCP tool schemas are not included; see the "MCP tools" line in /context.');
    if (summary.duplicates.length) {
      const list = summary.duplicates.map((d) => `${d.name} (${d.ids.join(', ')})`).join('; ');
      console.log(`\nSame skill name in several plugins: ${list}`);
    }
    if (unknown.length) console.log(`\nNot an enabled plugin, skipped: ${unknown.join(', ')}`);
    if (drop.size) {
      const pct = Math.round((100 * saved) / (summary.totalTokens || 1));
      console.log(`\nDisabling ${commands.length} plugin${commands.length === 1 ? '' : 's'} removes ~${saved} always-on tokens (${pct}%).`);
    }
  }
  if (flag('--apply')) {
    for (const c of commands) {
      console.log(`$ ${c}`);
      execSync(c, { stdio: 'inherit' });
    }
    if (commands.length) console.log('Restart Claude Code for the change to take effect.');
  } else if (commands.length && !flag('--json')) {
    console.log('Dry run. Re-run with --apply to disable them (undo: claude plugin enable <id>).');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(`skill-diet: ${err.message}`);
    process.exit(1);
  }
}
