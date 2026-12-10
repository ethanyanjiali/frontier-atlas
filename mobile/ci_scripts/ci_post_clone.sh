#!/bin/sh
set -eu
# Resolve relative to this script, independent of the runner's current directory.
ATLAS_REPOSITORY_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$ATLAS_REPOSITORY_DIR"
if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'; then
  brew install node@24
  PATH="$(brew --prefix node@24)/bin:$PATH"
  export PATH
fi
# Do not run desktop postinstall or download Electron in an iOS build.
npm ci --ignore-scripts --no-audit --no-fund
unset ATLAS_MOBILE_FIXTURE
node mobile/build-web.mjs
node --test mobile/*.test.mjs mobile/Web/*.test.mjs
swift test --package-path mobile/Core
