# Releasing the npm CLI

[Publish npm CLI](../.github/workflows/npm-publish.yml) packages the launcher and its exact-versioned Apple Silicon renderer. Both source manifests are private until staging stamps them with the release version.

| Event | Version | Registry operation |
| --- | --- | --- |
| Branch or tag push | Latest published stable GitHub Release, with the leading `v` removed | Pack, render a test video, run `npm publish --dry-run` for both packages |
| GitHub Release `released` | Event tag, e.g. `v1.2.3` → `1.2.3` | Sign, pack, test, then publish the native package followed by the launcher |

## Registry setup

The publishing identity needs write access to the `@motionswift` npm scope. For first publication, configure the repository's Actions secret `NPM_TOKEN` with a granular write token for that scope that allows automated publishing. For subsequent releases, configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for **both** packages with GitHub organization `rxtech-lab`, repository `MotionSwift`, workflow `npm-publish.yml`, and direct `npm publish` permission. Once configured, remove the bootstrap token.

The macOS release build uses the existing `BUILD_CERTIFICATE_BASE64`, `P12_PASSWORD`, and `SIGNING_CERTIFICATE_NAME` secrets. The GitHub-hosted publishing job receives the verified tarballs. The release creator uses the existing `RELEASE_TOKEN` to generate downstream release events. If publication stops between packages, use **Re-run failed jobs** to reuse the verified artifacts.

## Local verification

On the Apple Silicon build host with the repository's [build dependencies](current-implementation.md#build-and-commands), use a fresh staging directory:

```sh
make compiler native
stage=$(mktemp -d)
version=$(git describe --tags --abbrev=0 | sed 's/^v//')
bash scripts/package-npm.sh "$version" "$stage"
npm pack "$stage/cli-darwin-arm64" --pack-destination "$stage"
npm pack "$stage/cli" --pack-destination "$stage"
bash scripts/test-npm-cli.sh "$stage/motionswift-cli-$version.tgz" "$stage/motionswift-cli-darwin-arm64-$version.tgz"
```
