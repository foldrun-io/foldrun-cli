# Signed site releases (koder from cloudagent.ir)

Security review C-2, 22 Dec 2026. cloudagent.ir serves koder's package
*and* its sha256 from one origin, behind an edge (ArvanCloud) that
terminates TLS. Whoever controls that origin or edge can serve a package
with a matching checksum, and every koder installed from the site takes
it at its next daily update. A signature made with a key that never
reaches the site fixes that. The site can still withhold a release, but
it can't forge one.

## What is signed, what checks it

| File | Signed by | Checked by |
|---|---|---|
| `koder.json` (version, file, sha256) | the release job (`scripts/bundle.mjs`, secret `KODER_SIGNING_KEY`) → `koder.json.sig` on the GitHub release | koder's update (`src/self-update.mjs` `bundleManifest`), `scripts/install-site.sh`, `scripts/install-site.ps1` |
| `desktop.json` (Claude Desktop packages) | whoever builds it, with the same kind of key → `desktop.json.sig` | the setup scripts (foldrun.ir `src/scripts/claude-code.{sh,ps1}`) |

The package itself is covered by the sha256 inside the signed
`koder.json`.

Signature format: cosign's. ECDSA P-256 over SHA-256 of the file's
exact bytes, DER, then base64, in `<file>.sig`. Each public key is
pinned as one base64 line (SPKI DER) in `src/self-update.mjs`
`RELEASE_KEYS`. The same lines go in `RELEASE_KEYS=""` in
`install-site.sh` and `$releaseKeys = ""` in `install-site.ps1`; a test
checks the three match.

**While `RELEASE_KEYS` is empty, nothing is checked, as before.** Once it
holds a key, a missing, unreadable or wrong signature is a refusal:
nothing is downloaded or installed.

## Making the key (Kousha)

Pick one of the two.

1. **CI secret.** On a trusted machine, never on the site or the edge:
   `node scripts/release-key.mjs new ~/koder-release-1` writes
   `koder-release.key` (mode 0600) and `koder-release.pub`, and prints
   the line to pin. Store the `.key` file's contents as the repository
   secret `KODER_SIGNING_KEY` (foldrun-cli, environment `release` if one
   guards publishing), then move the file offline.
2. **KMS.** Create an `ECC_NIST_P256` `SIGN_VERIFY` key. Replace the
   `KODER_SIGNING_KEY` env in `release.yml` with a cosign step:
   `cosign sign-blob --key awskms:///alias/koder-release --bundle b.json --use-signing-config=false --tlog-upload=false dist-koder/koder.json`
   then `jq -r .messageSignature.signature b.json > dist-koder/koder.json.sig`.
   The release role needs `kms:Sign` on that key only.
   `cosign public-key --key awskms:///alias/koder-release > pub.pem`
   prints the PEM. Turn it into the line to pin with
   `node --input-type=module -e 'import {keyLine} from "./src/self-update.mjs"; import fs from "fs"; console.log(keyLine(fs.readFileSync(0,"utf8")))' < pub.pem`.

Make a **second key the same way and keep it offline** (a password
manager or hardware token, not CI). Pin both from the start, so losing
or leaking one is fixed by a release the other one signs.

## Switching it on, in this order

Each step must be live before the next. Out of order, every site koder
refuses its updates.

1. `KODER_SIGNING_KEY` is set, so releases carry `koder.json.sig`.
   Check: `gh release view vX -R foldrun-io/foldrun-cli --json assets`.
2. The cloudagent.ir Worker serves `/koder/koder.json.sig` from the
   latest release, beside `koder.json`. Whoever builds `desktop.json`
   signs it outside the Worker, and the Worker serves
   `/desktop/desktop.json.sig`. Check: `curl -fsS https://cloudagent.ir/koder/koder.json.sig`.
3. Pin both public key lines in `src/self-update.mjs` (`RELEASE_KEYS`) and both
   installers, and in foldrun.ir's CloudAgent brand (`releaseKeys`).
   Release. From then on, the release job refuses to publish without a
   pinned key's signature.

A koder installed before step 3 does not check anything. It takes the
first pinned release on trust, and checks every update after that.

By hand: `node scripts/release-key.mjs verify koder.json` (pinned keys),
or `cosign verify-blob --key pub.pem --signature koder.json.sig --insecure-ignore-tlog=true koder.json`.

## Rotating

- **Planned.** Make the new key and pin it beside the old one (3 lines).
  Release. Wait until site installs have taken that release (the daily
  update, about a week). Then switch `KODER_SIGNING_KEY` to the new key.
  A later release drops the old line.
- **Signing key leaked.** Rotate the secret to the offline spare at once.
  Release a version that pins only the spare and a newly made second
  key; the spare signs it, so every koder takes it. Anything the leaked
  key signed in the meantime was also accepted, so treat it as an
  incident: check the site's `koder.json` history against GitHub's
  releases.
- **Both keys lost.** Koders that pin them cannot be moved by an update.
  People reinstall with `install.sh` from a release that pins new keys.

## What this does not cover

- The one-line setup itself (`curl … | bash`, `irm … | iex`) is fetched
  from the same site, so it is trusted on first use. A signature can't
  protect a script before it runs. People who want to check it can
  verify the published script with the pinned key, out of band.
- Rollback: a site can serve an older signed `koder.json`. koder's update
  never moves back, so this only affects a fresh install.
