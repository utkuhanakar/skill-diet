# skill-diet

[![test](https://github.com/utkuhanakar/skill-diet/actions/workflows/test.yml/badge.svg)](https://github.com/utkuhanakar/skill-diet/actions/workflows/test.yml) ![license: MIT](https://img.shields.io/badge/license-MIT-blue) ![no dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)

One table of every enabled Claude Code plugin, ranked by what it adds to each session, and a
reversible way to disable the ones you don't use in one go.

## Why

Every enabled plugin puts the names and descriptions of its skills, agents and commands into
Claude's context, used or not. Claude Code caps the skill listing at a share of the context window
(`skillListingBudgetFraction`, 1% by default). Above that cap it keeps every skill name but drops the
descriptions of the skills you use least, so Claude becomes less likely to pick them on its own.

With dozens of plugins installed, that is most of them. Disabling the plugins you never use is the
simplest fix, because `skillOverrides` doesn't apply to plugin skills.

## What Claude Code already gives you

Claude Code can tell you most of this one plugin or one screen at a time:

- `claude plugin details <plugin>`: a plugin's always-on token cost, per component.
- `/skill-doctor`: what each skill costs and which ones never run.
- `/doctor` and the **Not used recently** section of `/plugin`: plugins you haven't used.

skill-diet adds three things on top:

1. **One ranked table** of all enabled plugins, using Claude Code's own `plugin details` figure for each.
2. **Duplicate skill names** across plugins (for example three different `seo-audit` skills).
3. **Bulk disable with a dry run**, from a list you write, undone with `claude plugin enable`.

## Install

As a Claude Code plugin (inside Claude Code):

```
/plugin marketplace add utkuhanakar/skill-diet
/plugin install skill-diet@skill-diet
```

Or just the script, no install needed:

```bash
git clone https://github.com/utkuhanakar/skill-diet
cd skill-diet
node scripts/skill-diet.mjs
```

## Use

```bash
node scripts/skill-diet.mjs                          # ranked table + duplicate skill names
node scripts/skill-diet.mjs --drop drop.json         # dry run: what would be disabled, tokens removed
node scripts/skill-diet.mjs --drop drop.json --apply # runs claude plugin disable <id> for each
node scripts/skill-diet.mjs --json                   # machine-readable
```

`drop.json`: `{ "drop": ["figma@synced", "sales@synced"] }` · Undo: `claude plugin enable <id>`.
It only ever runs `claude plugin disable`, never uninstall. Restart Claude Code afterwards.

Example output (plugin names and numbers are illustrative):

```
4 enabled plugins · 182 skills · 3 agents · ~19400 always-on tokens

   tokens  skills  agents  mcp  plugin
✂   9800      96       0    2  sales@synced
    6100      58       0    0  marketing@synced
    2900      21       3    0  superpowers@official
     600       7       0    0  code-review@official
MCP tool schemas are not included; see the "MCP tools" line in /context.

Same skill name in several plugins: seo-audit (marketing@synced, sales@synced)

Disabling 1 plugin removes ~9800 always-on tokens (51%).
Dry run. Re-run with --apply to disable them (undo: claude plugin enable <id>).
```

## How it measures

The token column is Claude Code's own always-on figure from `claude plugin details`. The total is
before the listing cap, so a large total mostly means many skills lose their descriptions, not that
you pay all of it every turn. If your Claude Code is too old to have `plugin details`, the row is
marked `≈` and estimated as `ceil(chars / 4)` over each component's name, `description` and
`when_to_use`. MCP tool schemas aren't counted; `/context` shows them.

## My own numbers

On 23 Nov 2026 I had 61 plugins with 634 skills enabled. After this cleanup I kept 18 plugins and 95
skills.

Requirements: Node 18+, Claude Code CLI. No dependencies. Tests: `node --test "tests/*.test.mjs"`.

MIT License.
