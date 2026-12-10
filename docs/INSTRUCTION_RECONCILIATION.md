# Instruction reconciliation — 2026-10-28

Authoritative implementation specification: outer-workspace `.codex/playground/PTK_PLAYGROUND_IMPLEMENTATION_PLAN_v1.1.md`, indexed at its real path in `.codex/PLANS.md`. There is no `docs/PLAYGROUND_IMPLEMENTATION_PLAN.md` and no unversioned `.codex/playground/PTK_PLAYGROUND_IMPLEMENTATION_PLAN.md`; neither is to be created as a substitute.

The owning first-XSS-tranche record is `.codex/plans/playground/PTK_PLAYGROUND_XSS_DEPTH_AND_PRO_COVERAGE_2026-10-27.md`. Its separate states are:

| Question | Current evidence |
|---|---|
| Owner approved first tranche? | **Yes, 2026-10-27**, limited to that tranche. Later XSS batches are not approved. |
| Implemented in Playground? | **Yes.** The current XSS page links the two additional paired cases, and the Chromium/Firefox real-lab browser tests exercise the vulnerable/repaired contrasts. |
| PTK-native qualified on a pinned current build? | **No.** Prior native attempt stalled before a known-good canary could collect; it was not a valid product oracle. Auto was not qualified. |
| Complete Free/Pro XSS rule coverage? | **No.** The private ledger has candidate mappings but no native-qualified children; public starter labs are not comprehensive coverage. |

The private ledger is `pentestkit_tests/playground/xss-rule-lab-ledger.json` in the outer workspace. It records 114 relevant children, two browser-target candidates and zero native-qualified. This public note contains no private child IDs or rule mapping. A working, privately mapped Pro-only lab may still say “Pro — coming soon”; that label is about availability, not detection proof.

The stale README/index corpus numbers were reconciled with the current generated counts at Playground HEAD `a4f7534620c83b7209bb63e2d62ac8b54c75b45c`: 439 challenges and 756 targets. Historical counts are not current coverage or PTK results.

## Decisions still required

- P01's exact authored lab-track schema, validator, public resource and dependent P02 category rendering were separately approved by the owner on 2026-10-28 and implemented. This does not approve a guide schema, canonical-feed change, runtime behavior change or later XSS batch; each needs its own scoped Class C decision where applicable.
- NIDC native qualification requires the owner to select/pin the actual Full/Auto build hash, browser versions, engines and evidence owner. Until then its four PTK demonstration rows are blocked, even where browser/API controls pass.
- P02.1 Home navigation, P02.6 primary navigation/breadcrumbs and the approved data-driven category rendering are implemented. P02 grouping/qualification labels, shared guide metadata and further runtime contracts remain separate unfinished work.

No product extension, Portal, ZAP, Git staging, commit, push or PR operation is part of this reconciliation.
