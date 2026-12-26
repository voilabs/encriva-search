#!/bin/sh
# Starts Tor and up to two onion services:
#  - unless ONION=off, one in front of Encriva. Visitors who come through it reach the server from Tor's
#    address, never their own: the operator sees queries but not who asks.
#  - with DEPLOY_CLIENT_KEY, one in front of the deployer (deploy/deployer.ts), served only to the holder of
#    the matching client key (the CI): without it the address cannot even be looked up. This is how the CI
#    reaches the server without ever knowing its IP.
# Tor takes only an IP as a service's target, so the names are looked up here and again every 30 s: when a
# container is made anew (and gets a new IP) Tor is told to reload.
set -u
CONF=/tmp/torrc
HS=/var/lib/tor/onion
DHS=/var/lib/tor/deploy
TARGET=${ONION_TARGET:-encriva:8888}
DTARGET=${DEPLOY_TARGET:-deployer:9400}
KEY=${DEPLOY_CLIENT_KEY:-}

lookup() { getent hosts "${1%:*}" 2> /dev/null | awk '{ print $1; exit }'; }
write_conf() { # $1 Encriva's IP, $2 the deployer's IP (either may be empty)
    cp /etc/tor/torrc "$CONF"
    [ -n "$1" ] && printf 'HiddenServiceDir %s\nHiddenServicePort 80 %s:%s\n' "$HS" "$1" "${TARGET##*:}" >> "$CONF"
    [ -n "$2" ] && printf 'HiddenServiceDir %s\nHiddenServicePort 80 %s:%s\n' "$DHS" "$2" "${DTARGET##*:}" >> "$CONF"
    return 0
}

SITE=1
[ "${ONION:-on}" = off ] && SITE=0
DEPLOY=0
if [ -n "$KEY" ]; then
    # Never an open deploy service: it is only added once its one client key is in place.
    if printf %s "$KEY" | grep -Eq '^[A-Z2-7]{52}$'; then
        mkdir -p "$DHS/authorized_clients" && chmod 700 "$DHS" "$DHS/authorized_clients" \
            && rm -f "$DHS"/authorized_clients/*.auth \
            && printf 'descriptor:x25519:%s\n' "$KEY" > "$DHS/authorized_clients/ci.auth" && DEPLOY=1
    else
        echo "deploy: DEPLOY_CLIENT_KEY is not a Tor client key (52 letters A-Z, 2-7); the deploy service stays off" >&2
    fi
fi

if [ $SITE = 0 ] && [ $DEPLOY = 0 ]; then
    cp /etc/tor/torrc "$CONF"
    exec tor -f "$CONF"
fi

ip=""
dip=""
if [ $SITE = 1 ]; then
    for _ in $(seq 60); do
        ip=$(lookup "$TARGET")
        [ -n "$ip" ] && break
        sleep 1
    done
    [ -z "$ip" ] && echo "onion: ${TARGET%:*} was not found, the onion service waits for it" >&2
fi
[ $DEPLOY = 1 ] && dip=$(lookup "$DTARGET")
write_conf "$ip" "$dip"

tor -f "$CONF" &
pid=$!
trap 'kill -TERM $pid 2>/dev/null; wait $pid; exit 0' TERM INT

# Publish Encriva's address (not the keys, which stay in $HS) for the Encriva container to show. Tor writes
# it readable only by itself; the copy must be readable by Encriva's own user. The deploy address is never
# published: the operator reads it once (README, "Deploying from GitHub").
published=""
while kill -0 "$pid" 2> /dev/null; do
    if [ $SITE = 1 ] && [ -s "$HS/hostname" ] && [ "$(cat "$HS/hostname")" != "$published" ]; then
        cp "$HS/hostname" /onion/hostname.tmp && chmod 644 /onion/hostname.tmp && mv /onion/hostname.tmp /onion/hostname && published=$(cat "$HS/hostname")
    fi
    changed=0
    if [ $SITE = 1 ]; then
        now=$(lookup "$TARGET")
        if [ -n "$now" ] && [ "$now" != "$ip" ]; then
            ip=$now
            changed=1
        fi
    fi
    if [ $DEPLOY = 1 ]; then
        now=$(lookup "$DTARGET")
        if [ -n "$now" ] && [ "$now" != "$dip" ]; then
            dip=$now
            changed=1
        fi
    fi
    if [ $changed = 1 ]; then
        write_conf "$ip" "$dip"
        kill -HUP "$pid"
    fi
    sleep 30 &
    wait $!
done
wait "$pid"
