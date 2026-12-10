# Source-free native/offline workshop rehearsal

Organizer record template, 6 November 2026. Complete this once on native AMD64
and once on native ARM64 using the exact final image. Do not turn an emulated
run into a native PASS.

## Identity and machine record

| Field | Actual value |
|---|---|
| Date / reviewer | |
| OS / physical machine architecture | |
| Docker client / server / Compose versions | |
| Docker engine architecture / local or remote | |
| Registry digest and platform-specific image ID | |
| Image archive filename / SHA256, if used | |
| Compose file SHA256 | |
| Browser and interactive PTK version / exact approved artifact | |
| Internet physically disconnected / how confirmed | |
| Machine/source checkout absent | |
| Startup and restart seconds | |
| Machine-check JSON / diagnostics paths | |

Load or pull the image **before** disconnecting, according to the setup guide.
Use a fresh supported attendee installation without a source checkout, Node,
npm, an image build or registry login. Set the exact image variable in the same
shell throughout. Do not change machine-wide browser security or Docker settings.

The machine-check scripts never pull/load/build/install and do not browse targets.
They start a disposable container from the already-loaded image with the supplied
isolation, confirm both listeners via the image's strict healthcheck, restart once,
then remove only their owned container. A90second wait is retained for each start;
a timeout is FAIL, not grounds to relax the threshold. Their JSON does not claim
physical disconnection or browser/scan coverage.

For macOS/Linux:

~~~sh
sh verify-attendee-image.sh 'EXACT_LOCAL_OR_DIGEST_REF' 'sha256:EXACT_PLATFORM_IMAGE_ID' 'linux/arm64' 'arm64-machine-check.json'
~~~

For PowerShell:

~~~powershell
.\Verify-AttendeeImage.ps1 -Image 'EXACT_LOCAL_OR_DIGEST_REF' -ExpectedImageId 'sha256:EXACT_PLATFORM_IMAGE_ID' -Platform 'linux/amd64' -ReceiptPath 'amd64-machine-check.json'
~~~

Use the actual platform and values from the release card. On macOS, the shell
check also reads the hardware ARM capability so a translated shell cannot be
mistaken for an Intel host. A remote Docker endpoint is rejected by the native
machine check; the tested host and local engine must agree.

## Visible journey: record independent outcomes

Start the ordinary attendee Compose service after the machine check. Keep the
internet disconnected, open the exact workshop path and perform these actions
through the UI. Do not inject setup requests or use native-message controls to
bypass an unsuccessful visible action.

| Exercise | Required visible positive/control contrast | Result / screenshot / notes |
|---|---|---|
| Saved Workspace | Ordinary text works on both; save prepared markup and navigate to the dashboard. Review interprets it, repaired displays it literally. Clear each variant and repeat. | |
| Support Widget | On127sender, open the localhost review target, then send using the separate button. Review inserts a strong element. Repaired rejects that foreign message and still shows its normal reply as literal text. | |
| Stored XSS | Separate Alice author/Bob viewer profiles. Save the page's harmless local proof as Alice; Bob loads it. Review executes only the local marker; repaired retains exact literal content. Restart/reset outside measurement and repeat. | |
| On-Demand Analytics | No library before action; Open analytics loads the bundled expected library/version. Review/control produce the same order summary; reload returns to unloaded state. | |
| PTK controls | Ordinary interactive Full UI starts/stops selected scans. Match the current qualification record; report observations/hints separately. Widget IAST classification remains a separate open issue until resolved. | |
| Cleanup | Stop scans, close owned target windows, Compose down. Ports3080/3443 no longer occupied by the test. | |

Browser fixture outcomes do not themselves establish PTK findings. The selected
native artifact qualification and presenter UI check must match the workshop
claims. Do not call the existing Widget IAST observation an accurately classified
cross-origin vulnerability merely because the independent browser contrast works.

## Decision

- [ ] Exact image/platform/card/checksums match.
- [ ] Native platform consistency and both-port health/restart/isolation pass.
- [ ] No source checkout, dependency installation, image build or registry login.
- [ ] All four visible exercises and reset/repeat pass while disconnected.
- [ ] Supported browser/interactive extension installation and actual UI controls pass.
- [ ] Every failed/untested/emulated condition has its own explicit status.
- [ ] Reviewer signs the bounded machine/fixture result; image security and release
      authorization remain separate owner decisions.

Decision: **PASS / FAIL / BLOCKED / NOT RUN**.
Reviewer/date/evidence:
