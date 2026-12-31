#!/bin/bash
# Packs Dockside for a release: the page, its small server, and what puts it
# on the display of a Raspberry Pi.  Not the tests, the first drafts and the
# pictures of docs/: those stay in the repository.
#
#   ./pack.sh                    dist/dockside-<commit>.zip, of the last commit
#   ./pack.sh v0.2.0             dist/dockside-v0.2.0.zip, of that tag
#   ./pack.sh v0.2.0 <folder>    into another folder
#
# It takes what is committed, not what lies in this folder, so one commit gives
# one and the same file.  "unzip -z" on it says which commit that was.
set -euo pipefail
cd "$(dirname "$0")"

TAG="${1:-}" OUT="${2:-dist}"
COMMIT="$(git rev-parse --verify "${TAG:-HEAD}^{commit}")"
NAME="dockside-${TAG:-$(git rev-parse --short "$COMMIT")}"

# The page says its version in Settings, About.  A release is not to have another
VERSION="$(git show "$COMMIT:app/store.js" | sed -n "s/^export const VERSION = '\([^']*\)'.*/\1/p")"
case "${TAG:-v$VERSION}" in
    "v$VERSION"|"v$VERSION".*) ;;
    *) echo "The page calls itself $VERSION (VERSION in app/store.js), and the tag is $TAG" >&2; exit 1 ;;
esac

mkdir -p "$OUT"
# (a .zip has the local time of the files, whatever the zone is)
TZ=UTC git archive --format=zip --prefix="$NAME/" -o "$OUT/$NAME.zip" "$COMMIT" \
    app pi index.html serve.mjs stamp.mjs LICENSE README.md
echo "$OUT/$NAME.zip"
