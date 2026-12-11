---
name: skill-diet
description: Use when Claude Code feels slow or forgetful about skills, the user hits usage limits, has hundreds of plugins/skills installed, or asks to audit, measure, prune or clean up plugins and skills.
---

# Skill Diet

When hundreds of skills are installed, Claude Code has to shorten the skill listing: most skills
appear without their descriptions, so the model can no longer tell when to use them. Skill Diet
measures that cost and prunes it.

1. Measure: `node ${CLAUDE_PLUGIN_ROOT}/scripts/skill-diet.mjs` — enabled plugins ranked by
   description tokens, plus skill names that collide across plugins.
2. Propose a drop list with the user. Keep anything their projects, routing rules or CLAUDE.md use.
   Write it as `{"drop": ["plugin@marketplace", ...]}`.
3. Dry run: `node ${CLAUDE_PLUGIN_ROOT}/scripts/skill-diet.mjs --drop <file>` — shows ✂ rows and
   the tokens saved.
4. Apply only after the user agrees: add `--apply`. It runs `claude plugin disable <id>` (never
   uninstall). Undo any one with `claude plugin enable <id>`.
5. Tell the user to restart Claude Code; re-run step 1 to show before/after.
