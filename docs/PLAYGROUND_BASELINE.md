# Playground baseline — 2026-10-28

This is a fixture and harness baseline, **not** a PTK release or native-finding qualification. The owner stopped their own server; browser tests and preflight used temporary loopback servers and did not restart it.

## Provenance and boundaries

- Repository: `/Users/ptk/dev/ptk_pro/ptk-playground`, Git HEAD `a4f7534620c83b7209bb63e2d62ac8b54c75b45c` before these working-tree edits; package `@ptklabs/ptk-playground` with a lockfile. The outer workspace is not the package root.
- Node `v22.16.0`, npm `11.6.2`, Playwright `1.58.1` (Chrome for Testing `145.0.7632.6`, Firefox `146.0.1`). Tests ran on macOS with temporary localhost servers. The restricted sandbox cannot bind loopback (`listen EPERM`); the identical browser suite was therefore run with loopback permission, without changing the browser sandbox or target.
- `catalog/generated/counts.json` at the pinned HEAD reports 439 challenges, 756 targets, 317 atomic challenges, 78 advanced labs, 126 generated SAST and 149 generated IAST atomics. `catalog/missions.json` has 27 authored missions. These numbers count fixtures/catalogue entries, **not** verified PTK findings.
- Source contracts are authored in `catalog/missions.json`, source-ledger inputs and fixture files. `catalog/challenges.json`, `catalog/families.json`, `catalog/playlists.json` and generated counts are produced by existing scripts. Do not hand-edit generated files. Some `/labs/<scenario>/` URLs are virtual routes served by `passive/server.mjs`; the direct `targets/` remain scanner-neutral.

## Baseline checks

| Check | Observed result | Meaning |
|---|---|---|
| `npm ci --ignore-scripts` | PASS; 4 packages installed | Ran only in the verified Playground checkout. |
| `npm run catalog:check` | PASS | Current authored and generated catalogue files agree. |
| `npm test` | PASS, 38/38 after the Home navigation test | Structural assertions; not native PTK detection. |
| `npm run test:browser` | PASS, 19/19 after the count correction; affected Home/subpath tests PASS 2/2 after the final layout-only edit | Three baseline failures were stale `15`-mission assertions against the current 27-mission source. The first baseline run had 14/19; two additional failures were not repeatable in the second baseline run. The three assertions now derive expectations from the authored mission feed, without changing application behaviour. The full suite was not repeated after the final Home-only markup edit. |
| `npm run demo:preflight` | PASS | Starts and stops its own loopback services; JWT Authorization and nested JSON positive/control checks passed. |
| Docker container smoke | NOT RUN | Run only when its prerequisite container is already running; do not start the owner's stopped server implicitly. |

## Presentation-only continuation, 2026-10-28

P02.6 now gives the Labs index and all five category pages the existing shared primary navigation, keyboard skip link and semantic breadcrumb. Play and Explore now link to Labs in their primary navigation. Paths remain relative to the project root for GitHub Pages subpath hosting. No target, scanner, catalogue schema, public JSON resource or runtime route/API changed. The existing source-ledger generator refreshed eight HTML fingerprints; canonical challenge and target counts remain 439 and 756.

Checks after this edit: `npm run catalog:check` PASS; `npm test` PASS 39/39; focused `node --test --test-concurrency=1 test/github-pages-subpath.browser.test.mjs test/playground.browser-smoke.mjs` PASS 2/2, including desktop/mobile overflow and project-subpath navigation. At this earlier checkpoint, the entire browser suite had **not** been rerun after P02.6 and P01 was still unapproved. The later approved P01 result is recorded below. These are fixture/navigation checks, not native PTK evidence.

## Approved P01/P02 category continuation, 2026-10-28

The owner subsequently approved the scoped `catalog/lab-tracks.json` overlay, validator, two static resources, and dependent category rendering. Five ordered tracks now reference 25 existing canonical challenge IDs; case records and target definitions are not duplicated. Generated inventories changed only to account for one authored renderer and two infrastructure resources, with 439 challenge records and 756 scanner targets retained. Static project-subpath pages omit runtime-only target links and retain static guide fallbacks. No current PTK-native finding is claimed.

From the guarded Playground checkout, `catalog:generate` followed by `catalog:check` passed; a second generation produced byte-identical generated-file hashes. `npm test` passed 40/40, `npm run test:browser` passed 19/19 across its Chromium/Firefox cases, the focused keyboard follow-up passed 2/2, and `npm run demo:preflight` passed. The first restricted preflight attempt failed at loopback bind with `EPERM` before its checks; the loopback-capable retry passed. The owner's stopped server was not restarted by these commands. The next NIDC native-evidence gate remains blocked pending a pinned PTK build/browser/engine and two clean review/control runs for four distinct demos.

The public browser tests prove vulnerable/repaired fixture contrasts for the covered cases. A browser marker is not a native PTK alert. No current Full/Auto build, extension hash, browser/version and engine combination has been agreed and pinned for NIDC qualification. Therefore all four proposed NIDC PTK demonstrations remain **UNQUALIFIED** until the required current-build positive and clean control runs are recorded twice in fresh profiles.

## Baseline issues and next gates

1. Browser assertions drifted when the mission feed grew from 15 to 27. The correction derives expected card/target counts from `catalog/missions.json`; it does not lower coverage or remove tests. The three affected tests passed in isolation and the full suite passed 19/19. A later Home-only three-column presentation edit passed its two affected browser tests on desktop/mobile and a GitHub Pages subpath. This is fixture/harness qualification, not a PTK-native finding matrix.
2. At the baseline checkpoint, `labs/index.html` duplicated category and SQL cards and Home had a special JWT nav link. The later owner-approved P01/P02 presentation change removed that duplication. The first-XSS-tranche approval alone did **not** authorize the new schema; the separate 2026-10-28 P01 decision did.
3. Existing category and guide links have passed route checks in covered browser tests, but a complete orphan-link/descriptions/static-runtime audit for all 439 catalogue entries has not been performed. Do not claim it has.
4. The private XSS rule-to-lab ledger exists and was checked for aggregate counts. Its candidate target mappings are not native findings; details and private rule IDs must remain outside the public repository.

Only the user stages, commits, pushes or changes Git refs. The separate P01 approval is limited to its recorded overlay, validator, resource registration and category rendering; this baseline does not authorize further schemas, feed or runtime changes.
