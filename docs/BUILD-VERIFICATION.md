# Verifying Jelajah CI artifacts

Starting with Beta 41, the four platform builds run with read-only repository
permissions. A separate main-branch verification job downloads their exact
outputs, creates Sigstore/GitHub Artifact Attestations for each package and
checksum file, then verifies each against the repository, workflow, branch,
and commit. Pull requests do not receive this publishing job.

1. Open a successful **Bundle desktop** main-branch workflow run in the
   official `ryandaaa/jelajah` repository; note its commit SHA.
2. Download and extract the matching platform artifact. In the extracted
   folder, use a current GitHub CLI (authenticate if required):
   ```sh
   gh attestation verify "./jelajah_0.1.0~beta41_amd64.deb" \
     --repo ryandaaa/jelajah \
     --signer-workflow ryandaaa/jelajah/.github/workflows/build-desktop.yml \
     --source-ref refs/heads/main --source-digest COMMIT_SHA \
     --deny-self-hosted-runners
   ```
   Substitute the artifact filename and the verified run commit SHA. Run
   the same command on the RPM, AppImage or portable application ZIP as needed.
3. On Linux also run `sha256sum -c SHA256SUMS.txt` in the extracted
   artifact directory. The checksum alone detects corruption, not origin.

Do not install a package whose provenance is missing or invalid. Older betas
and local builds do not have this CI attestation. Linux packages are not
signed with a separately distributed maintainer GPG key; Windows binaries are
not Authenticode-signed and macOS bundles remain ad-hoc signed, not notarized.
OS-native signing requires owner-controlled trust credentials and is separate.

Actions are pinned to full upstream commit IDs; Node and Python to exact
patch versions; Electron to an exact release and SHA-256 for each platform;
npm to the committed lockfile. PR and main builds audit the locked production
dependencies and fail on moderate or higher advisories. Hosted runner images,
APT packaging tools, and runner-provided CLI can change independently; this
is not a bit-for-bit reproducible build. Review and update pins when security
fixes become available.

References: [GitHub artifact attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations),
[verification](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/increase-security-rating).
