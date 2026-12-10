# Playground image release — owner procedure

Current public release: **`dpodgurskiy/ptk-playground:1.1.0`**, published by the owner on 11 November 2026. [Docker Hub](https://hub.docker.com/r/dpodgurskiy/ptk-playground).

Immutable index: `sha256:9377200cead030d571e6f0637202dbd88a5f0e14f7cf86c2127bf524ce61ab6c`; only linux/amd64. Platform manifest: `sha256:1bee4806dd1312bfba2e315cb07f8a30aa8e1f8f92bbcf27125130eb3c65acb9`; qualified configuration: `sha256:69137df3f6732be648d65718bdac501badb77ec5aed6258ed76752017d7d3c56`.

The owner performs registry publication. The exact AMD64 security review is approved. Network/offline testing was explicitly removed from this release scope; no offline-support promise is made. Public registry metadata/configuration and every layer are anonymously accessible. A fresh complete Docker pull has not yet been witnessed.

GHCR procedures below are retained as a separate future/default route; do not confuse their destination with this Docker Hub release.

There are two explicit paths. The current patched local images are **local derivatives with owner-approved Debian security updates** with a reviewed runtime-content manifest and recorded dirty source. A future native GitHub candidate rebuild has its own image IDs and scan evidence. An apt install during that rebuild can change the image. Never copy the local scan result or a local build claim into the CI result.


## Selected initial1.1.0 release: AMD64 only

The owner selected linux/amd64 for the initial release. ARM64 remains an
unreleased candidate pending native qualification. Every AMD64 source, image,
security and native-machine gates still apply. The owner-approved review records
`offlineValidation: {required:false, reason, decisionReference}` explicitly; this
exception is accepted only for the selected local AMD64 path.
The tested image bytes are unchanged.

Use a review with `"registry": "dpodgurskiy/ptk-playground"`, explicitly containing
`"platforms": ["linux/amd64"]` and one AMD64
image record. The local publisher requires the explicit flag and a literal
`-` in the unused ARM64-directory position:

~~~sh
node scripts/publish-local-image.mjs verify REVIEW_JSON REVIEW_SHA256 AMD64_DIR - SOURCE_SHA 1.1.0 LOCAL_CANDIDATE_ID SOURCE_MANIFEST_SHA256 --platform=linux/amd64
~~~

After all gates pass and the owner separately authorizes publication, the
corresponding publication command has the same arguments:

~~~sh
PTK_PLAYGROUND_RELEASE_AUTHORIZATION=publish-dockerhub-1.1.0 node scripts/publish-local-image.mjs publish REVIEW_JSON REVIEW_SHA256 AMD64_DIR - SOURCE_SHA 1.1.0 LOCAL_CANDIDATE_ID SOURCE_MANIFEST_SHA256 --platform=linux/amd64
~~~

This publishes only1.1.0-amd64 and a1.1.0 index containing its one reviewed
AMD64 manifest. It creates no ARM64 tag or descriptor. The index is explicitly
requested with `--prefer-index=true`, consistent with
[Docker's single-source index behaviour](https://docs.docker.com/reference/cli/docker/buildx/imagetools/create/).
Unknown flags, mismatched review platform scope or an omitted ARM64 directory
without the explicit selection fail before publication.

The default local invocation and native CI path retain the existing two-platform
requirement. A future two-platform review must name both platforms (or omit the
optional platform field for that default), provide both native/offline receipts
and use both directories. Version references remain immutable; adding ARM64 is a
later separately qualified release unless the owner explicitly changes tag policy.

## Default two-platform frozen local candidate procedure

1. Collect the exact per-platform archive, SPDX, fresh raw scan and metadata in separate AMD64/ARM64 directories. The fixed filenames consumed by the gate are `image.tar.gz`, `image.spdx.json`, `cves.json`, `metadata.json` and `CHECKSUMS.sha256`. Scout SARIF is accepted as the contents of cves.json; Trivy schema2 JSON is also supported.
2. Each metadata file uses schema `ptk-playground-image-candidate/v1`, origin `local-frozen`, candidateId `local-<runtime-manifest-prefix>`, sourceSha, full sourceManifestSha256, explicit sourceDirty, buildExecution `local derivative with owner-approved Debian security updates` (the earlier dependency-free value remains valid only for historical candidates), exact platform/imageId and archive/SBOM/scan hashes. NativePlatform and sourceChecks/content/health/apiSmoke/browserJourney/restart/secrets checks can be true only with actual evidence. ARM64 remains pending until the same frozen image is run on native hardware.
3. Copy the exact native script receipt to machine-check.json inside its platform bundle. Complete offline-rehearsal.json from the human-witness template after the four visible cases and resets; preserve its exact image/platform and machine-receipt SHA256. These two regular files are added after candidate freeze, outside the immutable four-file CHECKSUMS set. Pin their SHA256 values in the reviewed image fields machineCheckSha256 and offlineRehearsalSha256. The gate reads, rehashes and parses both records; a filename/reference alone is not proof. For future CI promotion, commit the reviewed non-sensitive files under release/evidence/amd64 and release/evidence/arm64; the workflow copies them into the matching candidate bundle before verification.

Complete an exact-image review from the template. It must identify the source manifest, both image IDs and receipt hashes, per-CVE/package High and Critical dispositions with reasons/evidence, fresh native offline-machine receipts, reviewer/date/expiry and explicit owner approval. A Critical finding fails unless it is the exactly characterized CVE-2023-45853/zlib1g MiniZip source-attribution case and the exact-image evidence establishes not_affected with component_not_present. Critical risk acceptance or mitigation cannot pass. No blanket exemption exists for a deliberately vulnerable application.
4. Hash the reviewed file. Verify using the read-only command below, substituting the exact reviewed paths and values:

```sh
node scripts/publish-local-image.mjs verify REVIEW_JSON REVIEW_SHA256 AMD64_DIR ARM64_DIR SOURCE_SHA 1.1.0 LOCAL_CANDIDATE_ID SOURCE_MANIFEST_SHA256
```

5. Only after explicit release authorization, sign in to GHCR through Docker using the owner's approved credential method. Never paste credentials into chat, command arguments, release files or public artifacts. Use a fresh working directory without an existing release-promotion.json.
6. The separate publish command requires the same exact arguments plus the scoped environment confirmation. It loads verified archives, checks exact config IDs/source labels, refuses existing version/platform tags, pushes those tested images and creates the two-platform index. It does not rebuild or install dependencies.

```sh
PTK_PLAYGROUND_RELEASE_AUTHORIZATION=publish-ghcr-1.1.0 node scripts/publish-local-image.mjs publish REVIEW_JSON REVIEW_SHA256 AMD64_DIR ARM64_DIR SOURCE_SHA 1.1.0 LOCAL_CANDIDATE_ID SOURCE_MANIFEST_SHA256
```

The environment value is an execution safeguard, not a substitute for the owner's release authorization. The local result is deliberately labelled unsigned and locally built. Preserve standalone source/build receipts, SPDX and archive checksums. Do not claim a GitHub SLSA build attestation for it. A later CI process may truthfully attest its promotion/release card without claiming to have built the local layers.

## Future native CI candidate

The manual release-image workflow defaults to candidate mode. The owner must first commit/push the reviewed source themselves, then explicitly approve the downloads listed below before dispatch. Source_sha must equal the dispatch run's exact main-branch commit, and package version must equal the selected release version.

Candidate jobs run serially on native ubuntu-24.04 and ubuntu-24.04-arm. They validate catalogue/source/production npm dependencies, build one image per platform, use the non-root/read-only/cap-drop/tmpfs/loopback launch, complete strict health/API/four-case browser/restart checks, scan all image advisories, require exact reviewed synthetic-fixture matching with no unexpected secrets and export the exact tested image archives. The test container uses the same ordinary Docker bridge semantics as the attendee launch. The browser journey asserts that selected requests remain local; this does not claim blocked network egress or physical disconnection. A clean attendee-machine disconnected rehearsal remains separate.

Archives receive GitHub-signed build provenance. The run retains full advisory reports and SPDX. Finding Critical/High advisories does not authorize release: every one requires an exact-image decision in the separate reviewed record. The candidate job performs no registry publication.

## Future CI promotion

Use publish mode with the exact successful candidate_run_id, source_sha, version and SHA256 of the reviewed release/image-review.json in main. The job:

- Requires the playground-release protected GitHub environment.
- Verifies candidate workflow/repository/source/run attempt, signed archive provenance, all file hashes, exact-image Critical/High dispositions, component absence and secret fixture policy plus native/offline evidence.
- Loads and promotes the tested archives; it never rebuilds after review.
- Refuses existing version/platform tags and fails closed on registry/auth errors.
- Pushes signed per-platform SBOM attestations and a truthful custom release-promotion attestation. The latter is a promotion claim, not a claim that the publishing job rebuilt the images.
- Runs subsequent anonymous digest pulls and health/API smoke on native AMD64/ARM64.

Configure the playground-release environment with required reviewers and restrict it to main before running publish mode. Creating an environment name in YAML alone does not create a review protection. Grant package-write only to the publishing job; candidate/validation jobs do not need registry credentials.

## GHCR owner setup and public verification

The namespace's current anonymous metadata request has not established public download access. A new GHCR package can initially be private. The owner must open the package's **Package settings → Change visibility → Public**, check repository access/Actions permissions, and confirm anonymous downloads before informing attendees. This account change is not performed by this preparation.

If first-publish anonymous verification fails because visibility is private, keep the release unannounced, change visibility and rerun only the failed verification jobs after the required download approval. Do not hide that failure as a Docker/runtime pass.

Use a fresh empty Docker configuration for an actual anonymous pull; an authenticated pull cannot establish attendee access. Test the published immutable index on both native architectures, keep the exact resulting platform/config IDs, and publish the final immutable index digest in the attendee instructions. The chosen version should not be overwritten; preserve the prior digest for rollback.

## CI downloads requiring the owner's approval before dispatch

- The commit-pinned checkout/setup-node/upload/download/attestation/login action code shown in the workflow, and exact Node22.23.4.
- Lockfile-pinned project dependencies via npm ci with scripts disabled; Playwright1.58.1's matching Chromium test assets and required Ubuntu browser system dependencies.
- The Dockerfile's official Node22 multiarch base digest, Debian Bookworm OpenSSL/system packages and locked sql.js1.14.2.
- Official Trivy0.76.2 Linux CLI asset, with embedded SHA256 per architecture, plus its public vulnerability database. No Docker account is required for this scanner path.
- Publication/anonymous verification image transfers and CI artifact transfers for the explicitly selected candidate.

The input phrase CI_DOWNLOADS_REVIEWED records that approval prerequisite; it is not itself permission. Do not dispatch a workflow from this chat without the required approval and separate remote-operation authorization.

## Primary references

- [Native GitHub-hosted runner labels](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
- [Docker multi-platform CI](https://docs.docker.com/build/ci/github-actions/multi-platform/)
- [GHCR and GitHub-token publication](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images)
- [Maintained signed-attestation action](https://github.com/actions/attest)
- [Exact archive attestation verification](https://cli.github.com/manual/gh_attestation_verify)
- [Trivy image/report flags](https://trivy.dev/docs/latest/references/configuration/cli/trivy_image/)
- [Trivy0.76.2 official assets](https://github.com/aquasecurity/trivy/releases/tag/v0.76.2)


## One release writer and partial-promotion recovery

Choose exactly one publication path/operator for1.1.0. The version existence probe and subsequent push are not an atomic registry lock across other actors. Workflow concurrency serializes this workflow/version, but does not serialize a separate local publisher. Do not run both writers for the same version.

A partial push or later attestation failure can leave platform tags or an index present. Keep the release unannounced. First inspect the existing immutable registry manifests read-only and compare their config IDs/digests with the approved record. The owner can then authorize only the missing promotion/attestation steps, or select a new reviewed version if any identity differs. Do not rebuild, delete or overwrite existing version tags as an automatic recovery.

Publishing an image does not publish its public setup files. Before announcement, the owner must publish the exact Compose file, setup/release card, archive checksums and any offered offline archives at a public source-free download location. A GitHub Actions artifact alone is not the promised anonymous attendee handoff.

For local frozen candidates, preserve the metadata's historical nativePlatform flag, including false for an emulated preparation. Do not rewrite that history into a native build claim. The separate hashed machine-check.json and human offline-rehearsal.json prove the later native run of the exact image. Physical internet disconnection remains a human witness claim, never an automatically inferred fact.

## Exact security evidence and private reports

Keep complete raw scanner reports private. Public cves.json retains every vulnerability, including raw Critical/High findings, and omits secret Match/Code results. Metadata binds its public scanSha256 and the private source hashes rawVulnerabilityReportSha256 and rawSecretsReportSha256. These two private hashes may coincide for a combined local report. Do not upload the private combined report.

Place fixed secret-fixture-policy.json and secret-check.json in each bundle, with the policy-referenced regular inventory JSON beside them. Metadata pins secretFixturePolicySha256 and secretCheckSha256. The policy matches exact image path, full-file SHA256, Trivy rule, line range, SHA256 of the already-redacted Match representation and expected count; each entry explains its synthetic training purpose. The parsed inventory binds the image, platform and archive SHA256. New paths/rules/line ranges/file bytes/match hashes/counts fail; globs and general teaching exceptions are unsupported. The main per-image owner review must separately set secretFixturePolicyApproved true and pin the same policy/receipt hashes. Technical matching does not grant that approval.

For the narrowly characterized Critical case, add component-absence.json and its referenced effective-image inventory. The main review pins componentAbsenceSha256 and explicitly sets criticalComponentAbsenceApproved true. The gate parses exact CVE/PURL/package/version/architecture, checks MiniZip paths and package/file inventory absence, and requires Debian primary attribution evidence. It preserves raw Critical severity. Data proposals may retain ownerApproval false: the separately dated, exact-hash main owner review is the authorization record. Other Critical cases remain blocked.

Future CI uses proposed release/secret-fixture-definitions.json, hashes actual full image files in an isolated read-only/no-network container, and writes image-specific sanitized policy/check/inventory files. It retains raw secret reports outside uploaded artifacts. Raw Critical findings are retained in candidate metadata pending owner review. All proposed definitions and evidence are excluded from the runtime image. Local inventory evidence is not reused as proof of a future clean CI image.

The proposed unpacked image budget remains 300,000,000 bytes for canonical fresh CI builds and the compressed budget remains 120,000,000 bytes. The patched local ARM64 derivative measures 305,369,919 unpacked bytes because earlier layers remain. Selecting that exact local image requires an explicitly documented owner budget exception in the release review; the global budget is not raised and no exception is presumed.
