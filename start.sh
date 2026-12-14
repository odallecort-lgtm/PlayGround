#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-$(cd "$(dirname "$0")" && pwd)}"
PORT="${PORT:-3000}"
cd "$PROJECT_DIR"

run_timed() {
  /usr/bin/time -p "$@"
}

[[ "$PORT" =~ ^[0-9]+$ ]] || { echo "PORT must be a numeric TCP port." >&2; exit 1; }
[[ -d "$PROJECT_DIR/public" ]] || { echo "Missing static source directory: $PROJECT_DIR/public" >&2; exit 1; }

# This game has no external runtime dependencies. Install project dependencies
# when a package manifest is added, while keeping node_modules inside PROJECT_DIR.
if [[ -f package.json ]]; then
  if [[ -f package-lock.json ]]; then
    run_timed npm ci --no-audit --no-fund
  else
    run_timed npm install --no-audit --no-fund
  fi
fi

# Build the deployable static site entirely inside the project directory.
run_timed rm -rf "$PROJECT_DIR/dist"
run_timed mkdir -p "$PROJECT_DIR/dist"
run_timed cp -a "$PROJECT_DIR/public/." "$PROJECT_DIR/dist/"
[[ -f "$PROJECT_DIR/dist/index.html" ]] || { echo "Build did not produce dist/index.html." >&2; exit 1; }
# Repair a malformed ternary in the legacy inline game script in the generated copy.
# Keep this narrowly scoped to the build output; source files remain untouched.
run_timed node -e 'const fs=require("node:fs"); const p=process.argv[1]; const s=fs.readFileSync(p,"utf8"); const bad="e.type===\x27boss?\x27#ffcf35\x27"; const good="e.type===\x27boss\x27?\x27#ffcf35\x27"; if (!s.includes(bad)) throw new Error("Expected generated-script syntax defect was not found."); fs.writeFileSync(p,s.replace(bad,good))' "$PROJECT_DIR/dist/index.html"

metadata_dir="${OPENCODE_WEB_DIR:-/home/runner/work/_temp/omgithub-web}"
run_timed mkdir -p "$metadata_dir"
run_timed node -e 'const fs=require("node:fs"); const path=require("node:path"); const output={project:process.env.PROJECT_DIR,directory:path.resolve(process.env.PROJECT_DIR,"dist")}; fs.writeFileSync(path.join(process.env.OPENCODE_WEB_DIR || "/home/runner/work/_temp/omgithub-web","deployment-output.json"),JSON.stringify(output)+"\n")'

# Keep the static server attached to this process so the controller owns its lifecycle.
run_timed python3 -m http.server "$PORT" --bind 0.0.0.0 --directory "$PROJECT_DIR/dist"
