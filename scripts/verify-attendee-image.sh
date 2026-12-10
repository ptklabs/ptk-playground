#!/bin/sh
# Source-free machine check only. Never pulls, loads, builds, installs or scans.
set -eu
umask 077
usage() { printf '%s\n' 'Usage: sh verify-attendee-image.sh IMAGE EXPECTED_IMAGE_ID linux/amd64|linux/arm64 RECEIPT.json' >&2; exit 2; }
[ "$#" -eq 4 ] || usage
image=$1
expected_id=$2
platform=$3
receipt=$4
case "$image" in ''|-*|*[!A-Za-z0-9._:/@-]*) usage ;; esac
case "$expected_id" in sha256:*) ;; *) usage ;; esac
[ "${#expected_id}" -eq 71 ] || usage
case "${expected_id#sha256:}" in *[!0-9a-f]*) usage ;; esac
case "$platform" in linux/amd64) expected_arch=amd64 ;; linux/arm64) expected_arch=arm64 ;; *) usage ;; esac
[ ! -e "$receipt" ] || { printf '%s\n' 'Receipt already exists; choose a new path.' >&2; exit 2; }
[ ! -e "$receipt.log" ] || { printf '%s\n' 'Diagnostic file already exists; choose a new path.' >&2; exit 2; }
command -v docker >/dev/null 2>&1 || { printf '%s\n' 'Docker CLI is required.' >&2; exit 2; }
normalize_arch() {
  case "$1" in x86_64|amd64|AMD64|x64|X64) printf amd64 ;; aarch64|arm64|ARM64|Arm64) printf arm64 ;; *) printf unknown ;; esac
}
phase=preflight
status=FAIL
container_id=''
host_arch=unknown
engine_arch=unknown
runtime_arch=unknown
engine_os=unknown
image_id=''
cold_seconds=0
restart_seconds=0
cleanup_status=NOT_NEEDED
started_at=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
name=ptk-playground-machine-check-$$
cleanup_and_receipt() {
  code=$?
  trap - EXIT HUP INT TERM
  if [ -n "$container_id" ]; then
    if ! (set -C; docker logs "$container_id" > "$receipt.log" 2>&1); then status=FAIL; code=1; fi
    if docker rm --force "$container_id" >/dev/null 2>&1; then
      cleanup_status=PASS
    else
      cleanup_status=FAIL
      status=FAIL
      code=1
    fi
  fi
  finished_at=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
  # All interpolated identity values are validated against restricted character sets.
  # noclobber prevents replacing an existing user receipt.
  (
    set -C
    cat > "$receipt" <<EOF
{
  "schema": "ptk-playground-machine-check/v1",
  "status": "$status",
  "phase": "$phase",
  "startedAt": "$started_at",
  "finishedAt": "$finished_at",
  "imageRef": "$image",
  "expectedImageId": "$expected_id",
  "imageId": "$image_id",
  "platform": "$platform",
  "hostArchitecture": "$host_arch",
  "engineOs": "$engine_os",
  "engineArchitecture": "$engine_arch",
  "runtimeArchitecture": "$runtime_arch",
  "nativePlatformConsistency": "$status",
  "coldHealthySeconds": $cold_seconds,
  "restartHealthySeconds": $restart_seconds,
  "waitBudgetSecondsPerStart": 90,
  "strictBothPortHealth": "$status",
  "isolation": "$status",
  "cleanup": "$cleanup_status",
  "sourceCheckoutRequired": false,
  "pullAttempted": false,
  "loadAttempted": false,
  "buildAttempted": false,
  "dependencyInstallAttempted": false,
  "browserJourney": "NOT_RUN",
  "ptkScan": "NOT_RUN",
  "offlineDisconnection": "NOT_VERIFIED"
}
EOF
  ) || { printf '%s\n' 'Could not write new receipt.' >&2; exit 1; }
  printf '%s\n' "$status: $phase; receipt: $receipt"
  exit "$code"
}
trap cleanup_and_receipt EXIT
trap 'exit 130' HUP INT TERM
host_arch=$(normalize_arch "$(uname -m)")
if [ "$(uname -s)" = Darwin ] && [ "$(sysctl -n hw.optional.arm64 2>/dev/null || printf 0)" = 1 ]; then host_arch=arm64; fi
endpoint=${DOCKER_HOST-}
if [ -z "$endpoint" ]; then endpoint=$(docker context inspect --format '{{.Endpoints.docker.Host}}'); fi
case "$endpoint" in unix://*) ;; *) printf '%s\n' 'Use a local Docker engine for native-machine qualification.' >&2; exit 1 ;; esac
engine_os=$(docker info --format '{{.OSType}}')
engine_arch=$(normalize_arch "$(docker info --format '{{.Architecture}}')")
[ "$engine_os" = linux ] || { engine_os=unknown; printf '%s\n' 'Docker must run Linux containers.' >&2; exit 1; }
[ "$engine_arch" = "$expected_arch" ] && [ "$host_arch" = "$expected_arch" ] || {
  printf '%s\n' 'Host, Docker engine and requested image must match for a native-machine check.' >&2; exit 1;
}
phase=image-identity
image_id=$(docker image inspect "$image" --format '{{.Id}}')
[ "$image_id" = "$expected_id" ] || { image_id=''; printf '%s\n' 'Loaded image ID differs from release card.' >&2; exit 1; }
[ "$(docker image inspect "$image" --format '{{.Os}}/{{.Architecture}}')" = "$platform" ] || {
  printf '%s\n' 'Loaded image platform differs from release card.' >&2; exit 1;
}
[ "$(docker image inspect "$image" --format '{{.Config.User}}')" = node ] || {
  printf '%s\n' 'Expected image USER node.' >&2; exit 1;
}
phase=create-isolated-container
container_id=$(docker create --pull=never --name "$name" --init --read-only \
  --tmpfs /tmp:rw,size=16m,mode=1777 --cap-drop ALL \
  --security-opt no-new-privileges:true \
  --publish 127.0.0.1:3080:3080 --publish 127.0.0.1:3443:3443 \
  --env PTK_PLAYGROUND_HOST=0.0.0.0 --env PTK_PASSIVE_HTTP_PORT=3080 --env PTK_PASSIVE_HTTPS_PORT=3443 "$image")
case "$container_id" in ''|*[!0-9a-f]*) container_id=''; exit 1 ;; esac
[ "${#container_id}" -eq 64 ] || { container_id=''; exit 1; }
wait_healthy() {
  began=$(date +%s)
  while :; do
    health=$(docker inspect "$container_id" --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}}')
    case "$health" in healthy) return 0 ;; unhealthy|missing) return 1 ;; starting) ;; *) return 1 ;; esac
    now=$(date +%s)
    [ $((now - began)) -lt 90 ] || return 1
    sleep 1
  done
}
phase=cold-health
cold_began=$(date +%s)
docker start "$container_id" >/dev/null
wait_healthy || { printf '%s\n' 'Cold start did not become healthy within budget.' >&2; exit 1; }
cold_seconds=$(( $(date +%s) - cold_began ))
docker exec "$container_id" node passive/healthcheck.mjs
runtime_arch=$(normalize_arch "$(docker exec "$container_id" node -p process.arch)")
[ "$runtime_arch" = "$expected_arch" ] || exit 1
phase=isolation
[ "$(docker inspect "$container_id" --format '{{.HostConfig.ReadonlyRootfs}}')" = true ] || exit 1
[ "$(docker inspect "$container_id" --format '{{json .HostConfig.CapDrop}}')" = '["ALL"]' ] || exit 1
[ "$(docker inspect "$container_id" --format '{{.HostConfig.Privileged}}')" = false ] || exit 1
[ "$(docker inspect "$container_id" --format '{{.HostConfig.NetworkMode}}')" != host ] || exit 1
case "$(docker inspect "$container_id" --format '{{range .Mounts}}{{printf "%s:%s\n" .Type .Destination}}{{end}}')" in ''|tmpfs:/tmp) ;; *) exit 1 ;; esac
case "$(docker inspect "$container_id" --format '{{json .HostConfig.SecurityOpt}}')" in *no-new-privileges*) ;; *) exit 1 ;; esac
[ "$(docker inspect "$container_id" --format '{{(index (index .NetworkSettings.Ports "3080/tcp") 0).HostIp}}')" = 127.0.0.1 ] || exit 1
[ "$(docker inspect "$container_id" --format '{{(index (index .NetworkSettings.Ports "3443/tcp") 0).HostIp}}')" = 127.0.0.1 ] || exit 1
phase=restart-health
restart_began=$(date +%s)
docker restart --time 5 "$container_id" >/dev/null
wait_healthy || { printf '%s\n' 'Restart did not become healthy within budget.' >&2; exit 1; }
restart_seconds=$(( $(date +%s) - restart_began ))
docker exec "$container_id" node passive/healthcheck.mjs
status=PASS
phase=complete
