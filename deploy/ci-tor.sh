#!/usr/bin/env bash
# Starts a Tor client on the CI runner that can open the server's deploy onion (DEPLOY_ONION) with the
# client key (DEPLOY_AUTH_KEY). Nothing here learns, prints or stores the server's address.
set -euo pipefail
: "${DEPLOY_ONION:?}" "${DEPLOY_AUTH_KEY:?}"
if ! command -v tor > /dev/null; then
    sudo apt-get update -qq && sudo apt-get install -y -qq tor > /dev/null
    sudo systemctl stop tor 2> /dev/null || true # its own service would hold port 9050
fi
d=${RUNNER_TEMP:-/tmp}/tor-client
mkdir -p "$d/auth" "$d/data" && chmod 700 "$d" "$d/auth" "$d/data"
addr=${DEPLOY_ONION%.onion}
(umask 077 && printf '%s:descriptor:x25519:%s\n' "$addr" "$DEPLOY_AUTH_KEY" > "$d/auth/deploy.auth_private")
cat > "$d/torrc" << CONF
SocksPort 127.0.0.1:9050
DataDirectory $d/data
ClientOnionAuthDir $d/auth
Log notice file $d/log
RunAsDaemon 1
CONF
tor -f "$d/torrc" > /dev/null
for _ in $(seq 180); do
    grep -q 'Bootstrapped 100%' "$d/log" 2> /dev/null && {
        echo "Tor is up"
        exit 0
    }
    sleep 1
done
echo "Tor did not start"
tail -n 5 "$d/log"
exit 1
