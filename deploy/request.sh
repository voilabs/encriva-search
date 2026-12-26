#!/usr/bin/env bash
# Asks the server's deployer, through its onion service, to pull and start the new images, then waits for
# the result. Needs the Tor client from ci-tor.sh.
#   DEPLOY_ONION, DEPLOY_SECRET   from the GitHub secrets
#   GHCR_TOKEN, GHCR_USER          the job's own read-only token, used by the server for these pulls only
#   REPO                           ghcr.io/owner/name
#   SERVICES                       e.g. "encriva tor"; DIGEST_<SERVICE> the pushed image's digest
set -euo pipefail
: "${DEPLOY_ONION:?}" "${DEPLOY_SECRET:?}" "${GHCR_TOKEN:?}" "${GHCR_USER:?}" "${REPO:?}" "${SERVICES:?}" "${COMMIT:?}"
url="http://${DEPLOY_ONION%.onion}.onion"
SOCKS=${SOCKS:-127.0.0.1:9050}

images='{}'
for s in $SERVICES; do
    v="DIGEST_${s^^}"
    dg=${!v:-}
    [[ $dg =~ ^sha256:[0-9a-f]{64}$ ]] || {
        echo "no digest for $s"
        exit 1
    }
    suffix=""
    [ "$s" = encriva ] || suffix="-$s"
    images=$(jq -c --arg k "$s" --arg v "$REPO$suffix@$dg" '. + {($k): $v}' <<< "$images")
done
body=$(jq -cn --arg c "$COMMIT" --arg a "$GHCR_USER" --arg t "$GHCR_TOKEN" --argjson i "$images" '{commit: $c, actor: $a, token: $t, images: $i}')

sig() { printf '%s.%s' "$1" "$2" | openssl dgst -sha256 -hmac "$DEPLOY_SECRET" | awk '{ print $NF }'; }
call() { # <method> <path> <message to sign> [body]
    local ts
    ts=$(date +%s)
    curl -sS -o "$RUNNER_TEMP/out" -w '%{http_code}' --socks5-hostname "$SOCKS" --max-time 120 -X "$1" \
        -H "x-deploy-time: $ts" -H "x-deploy-signature: $(sig "$ts" "$3")" -H 'content-type: application/json' \
        ${4:+--data-binary "$4"} "$url$2" || echo 000
}

echo "Deploying ${COMMIT:0:7}: $SERVICES"
# A new onion service can take a minute to be reachable: try for up to 5 minutes. Each try is signed anew.
for i in $(seq 20); do
    code=$(call POST /deploy "$body" "$body")
    case $code in
        202)
            echo "Accepted"
            break
            ;;
        409)
            echo "Another deploy is running, waiting"
            sleep 30
            ;;
        000)
            echo "Server not reachable yet (try $i)"
            sleep 15
            ;;
        *)
            echo "Refused ($code): $(head -c 200 "$RUNNER_TEMP/out")"
            exit 1
            ;;
    esac
    [ "$i" = 20 ] && {
        echo "Gave up"
        exit 1
    }
done

# Wait for it (pulls go through Tor and can be slow). When Tor itself is replaced the answer pauses for a while.
last=""
for _ in $(seq 240); do
    sleep 10
    [ "$(call GET /status status)" = 200 ] || continue
    st=$(jq -r 'select(.commit == "'"$COMMIT"'") | .state + " " + .step' "$RUNNER_TEMP/out" 2> /dev/null || true)
    [ -n "$st" ] && [ "$st" != "$last" ] && {
        echo "$st"
        last=$st
    }
    case ${st%% *} in
        done) exit 0 ;;
        failed | rolled-back) exit 1 ;;
    esac
done
echo "No answer for 40 minutes"
exit 1
