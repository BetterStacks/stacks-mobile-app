#!/usr/bin/env bash
# Runs the Maestro e2e flows in e2e/flows against the app on a booted simulator / emulator.
#   e2e/run.sh [ios|android] [extra maestro test args, e.g. flows/08-search.yaml or --include-tags smoke]
set -euo pipefail
cd "$(dirname "$0")"

PLATFORM="${1:-ios}"; [[ $# -gt 0 ]] && shift

MAESTRO="$(command -v maestro || true)"
[[ -z "$MAESTRO" && -x "$HOME/.maestro/bin/maestro" ]] && MAESTRO="$HOME/.maestro/bin/maestro"
if [[ -z "$MAESTRO" ]]; then
  echo "Maestro is not installed. See e2e/README.md (curl -Ls https://get.maestro.mobile.dev | bash)." >&2
  exit 1
fi

# Maestro needs Java 17+. Use Homebrew's openjdk@17 when the default java is older.
if ! java -version 2>&1 | grep -qE 'version "(1[7-9]|[2-9][0-9])'; then
  for j in /opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home /usr/local/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home; do
    [[ -d "$j" ]] && export JAVA_HOME="$j" && export PATH="$j/bin:$PATH" && break
  done
fi
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true

ENV_ARGS=()
if [[ -f .env.local ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ -z "$line" || "$line" == \#* ]] && continue
    ENV_ARGS+=(-e "$line")
  done < .env.local
fi
[[ -n "${METRO_HOST:-}" ]] && ENV_ARGS+=(-e "METRO_HOST=$METRO_HOST")

DEVICE_ARGS=()
if [[ -n "${E2E_DEVICE:-}" ]]; then
  DEVICE_ARGS=(--device "$E2E_DEVICE")
elif [[ "$PLATFORM" == ios ]]; then
  UDID="$(xcrun simctl list devices booted | grep -oE '\(([0-9A-F-]{36})\) \(Booted\)' | head -1 | grep -oE '[0-9A-F-]{36}' || true)"
  [[ -z "$UDID" ]] && { echo "No booted iOS simulator. Boot one and install the app (e2e/README.md)." >&2; exit 1; }
  DEVICE_ARGS=(--device "$UDID")
elif [[ "$PLATFORM" == android ]]; then
  SERIAL="$(adb devices 2>/dev/null | awk 'NR>1 && $2=="device" {print $1; exit}')"
  [[ -z "$SERIAL" ]] && { echo "No Android emulator/device found by adb." >&2; exit 1; }
  DEVICE_ARGS=(--device "$SERIAL")
fi

mkdir -p results
TARGETS=("$@"); [[ ${#TARGETS[@]} -eq 0 ]] && TARGETS=(flows)
exec "$MAESTRO" "${DEVICE_ARGS[@]}" test "${ENV_ARGS[@]+"${ENV_ARGS[@]}"}" \
  --format junit --output results/report.xml --test-output-dir results/artifacts \
  "${TARGETS[@]}"
