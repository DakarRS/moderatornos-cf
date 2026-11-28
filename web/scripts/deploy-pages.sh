#!/usr/bin/env bash
# Builds the public site and deploys it to Cloudflare Pages (Direct Upload).
#
#   API_URL=... SITE_URL=... PAGES_PROJECT=moderatornos scripts/deploy-pages.sh [branch]
#
# Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the environment.
# The branch defaults to "preview"; use your production branch name to go live.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${API_URL:?set API_URL}" "${SITE_URL:?set SITE_URL}" "${PAGES_PROJECT:?set PAGES_PROJECT}"
branch="${1:-preview}"
out=pages-out

npx vite build
rm -rf "$out"
mkdir -p "$out/fonts"
cp -r dist/client/assets dist/client/favicon.svg dist/client/og-image.png dist/client/og-admin.png dist/client/_headers "$out/"
cp dist/client/assets/inter-latin-wght-normal-*.woff2 "$out/fonts/inter.woff2"
cp dist/client/assets/source-serif-4-latin-wght-normal-*.woff2 "$out/fonts/serif.woff2"
printf '/fonts/*\n  Cache-Control: public, max-age=31536000, immutable\n' >> "$out/_headers"
echo '{"version":1,"include":["/*"],"exclude":["/assets/*","/fonts/*","/og-image.png","/og-admin.png","/favicon*"]}' > "$out/_routes.json"

# Pages runs the whole app as one worker; entry.mjs hands /admin to the API worker.
npx esbuild entry.mjs --bundle --format=esm --platform=neutral --conditions=workerd,worker,browser \
  --external:node:* --external:cloudflare:* --main-fields=module,main --outfile="$out/_worker.js"

cat > "$out/wrangler.jsonc" <<JSON
{
  "name": "$PAGES_PROJECT",
  "pages_build_output_dir": ".",
  "compatibility_date": "2026-11-01",
  "compatibility_flags": ["nodejs_compat", "nodejs_compat_populate_process_env"],
  "services": [{ "binding": "ADMIN", "service": "${API_WORKER:-moderatornos-api}" }],
  "vars": { "API_URL": "$API_URL", "SITE_URL": "$SITE_URL", "IMAGE_ORIGINS": "${IMAGE_ORIGINS:-$API_URL}" }
}
JSON
rm -rf .wrangler/deploy
(cd "$out" && npx wrangler pages deploy . --project-name "$PAGES_PROJECT" --branch "$branch" --commit-dirty=true)
