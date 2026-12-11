# skill-diet

[![test](https://github.com/utkuhanakar/skill-diet/actions/workflows/test.yml/badge.svg)](https://github.com/utkuhanakar/skill-diet/actions/workflows/test.yml) ![license: MIT](https://img.shields.io/badge/license-MIT-blue) ![no dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)

**Your Claude Code has 600 skills and uses none of them well.**

When too many plugins are installed, Claude Code shortens the skill listing it shows the model:
most skills lose their descriptions, so Claude no longer knows when to use them — and you pay for
the rest in every session. `skill-diet` measures the cost per plugin and disables what you don't
use, reversibly.

## Real result (one Claude Pro user, 2026-11-23)

| | plugins | skills | description tokens |
|---|---|---|---|
| before | 61 | 634 | ~63,700 |
| after  | 18 | 95  | ~5,800 (−91%) |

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
node scripts/skill-diet.mjs                       # ranked report + duplicate skill names
node scripts/skill-diet.mjs --drop drop.json      # dry run: what would be disabled, tokens saved
node scripts/skill-diet.mjs --drop drop.json --apply   # claude plugin disable <id> for each
node scripts/skill-diet.mjs --json                # machine-readable
```

`drop.json`: `{ "drop": ["figma@synced", "sales@synced"] }` · Undo: `claude plugin enable <id>`.

Example report (plugin names and numbers are illustrative):

```
4 enabled plugins · 182 skills · ~19400 description tokens

   9800   96 skills  sales@synced
   6100   58 skills  marketing@synced
   2900   21 skills  superpowers@official
    600    7 skills  code-review@official

Duplicate skill names: seo-audit (marketing@synced, sales@synced)
```

With a drop list, rows to be disabled get a ✂ and the report ends with the tokens saved.
Nothing is disabled until you add `--apply`, and it only ever runs `claude plugin disable`, never uninstall.

As a Claude Code plugin it also ships a `skill-diet` skill, so you can just say
"my skills are a mess, audit them".

## How it measures

For every enabled plugin (`claude plugin list --json`) it reads each `SKILL.md` frontmatter and
estimates description tokens as `ceil(chars / 4)`. It's an estimate of listing pressure, not an
exact `/context` number — restart Claude Code and check `/context` for the real figure.

Requirements: Node 18+, Claude Code CLI. No dependencies. Tests: `node --test "tests/*.test.mjs"`.

MIT License.
