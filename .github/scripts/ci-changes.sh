#!/usr/bin/env bash
set -euo pipefail

write_outputs() {
  printf 'lint=%s\nunit=%s\nbuild=%s\n' "$1" "$2" "$3" >> "$GITHUB_OUTPUT"
}

base=''
case "$GITHUB_EVENT_NAME" in
  pull_request)
    # Checkout uses the PR merge commit. Its first parent is the base of the
    # exact merge being tested. Require the second parent before using it.
    if git rev-parse --verify --quiet HEAD^2 >/dev/null; then
      base=$(git rev-parse HEAD^1)
    fi
    ;;
  push)
    if [[ "$GITHUB_REF" == refs/heads/development ]]; then
      base=$PUSH_BEFORE
    fi
    ;;
esac

changed_files=$(mktemp)
trap 'rm -f "$changed_files"' EXIT

# Manual dispatches, tags and unavailable bases take the full path. Include
# both paths of a rename and keep unusual filenames intact with NUL delimiters.
if [[ -z "$base" ]] || ! git diff --no-renames --name-only -z "$base" HEAD -- > "$changed_files"; then
  write_outputs true true true
  exit 0
fi

lint=false
unit=false
build=false
while IFS= read -r -d '' path; do
  case "$path" in
    README.md|ci-optimization-report.md|docs/*.md|wrangler.toml)
      ;;
    eslint.config.js|serve.ts)
      lint=true
      ;;
    tests/*|src/__tests__/*|src/*/__tests__/*)
      lint=true
      unit=true
      ;;
    e2e/*.e2e.ts|playwright.config.ts)
      lint=true
      build=true
      ;;
    *)
      lint=true
      unit=true
      build=true
      ;;
  esac
done < "$changed_files"

write_outputs "$lint" "$unit" "$build"
