---
name: skill-diet
description: Use when the user has many Claude Code plugins installed, sees skills ignored or descriptions cut short, or asks to audit, rank, prune or clean up plugins and skills.
---

# Skill Diet

Every enabled plugin adds its skills', agents' and commands' names and descriptions to each session.
Claude Code caps the skill listing (1% of the context window by default) and drops the descriptions of
the least-used skills above that cap. Skill Diet ranks plugins by that cost so the user can disable
the ones they don't use.

1. Measure: `node ${CLAUDE_PLUGIN_ROOT}/scripts/skill-diet.mjs` — enabled plugins ranked by Claude
   Code's own always-on figure (`claude plugin details`), plus skill names that collide across plugins.
   `/skill-doctor` and `/plugin` (Not used recently) show which ones the user actually uses.
2. Propose a drop list with the user. Keep anything their projects, routing rules or CLAUDE.md use.
   Write it as `{"drop": ["plugin@marketplace", ...]}`.
3. Dry run: `node ${CLAUDE_PLUGIN_ROOT}/scripts/skill-diet.mjs --drop <file>` — shows ✂ rows and
   the tokens removed.
4. Apply only after the user agrees: add `--apply`. It runs `claude plugin disable <id>` (never
   uninstall). Undo any one with `claude plugin enable <id>`.
5. Tell the user to restart Claude Code; re-run step 1 to show before/after.
