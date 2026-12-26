#!/bin/sh
# Plays the part of whoever deploys the demo: sets OpenBao up once, and then gives each replica a wrapped SecretID of
# its own, again and again. A wrapped SecretID works once, so a replica that restarts needs a new one.
set -eu
export BAO_ADDR=http://openbao:8200

rm -f /credentials/*/wrapped-secret-id
# `bao status` ends with 1 as long as there is no answer.
while code=0; bao status > /dev/null 2>&1 || code=$?; [ "$code" -eq 1 ]; do sleep 1; done

if ! bao operator init -status > /dev/null 2>&1; then
    echo 'setting OpenBao up'
    BAO_TOKEN="$(bao operator init -recovery-shares=1 -recovery-threshold=1 -format=json | sed -n 's/.*"root_token": "\(.*\)".*/\1/p')"
    export BAO_TOKEN
    # The token works before OpenBao is active, and until then it can't write. This address says 200 only then.
    until wget -q -O /dev/null "$BAO_ADDR/v1/sys/health" 2> /dev/null && bao token lookup > /dev/null 2>&1; do sleep 1; done
    # The setup that packages/spleen/README.md tells people to do.
    awk '/^```sh$/ { on = 1; next } /^```$/ { on = 0 } on' /spleen.md > /tmp/setup.sh
    sh -eu /tmp/setup.sh > /dev/null
    bao write auth/approle/role/oath/role-id role_id=oath-demo > /dev/null
    # This script goes on with a token that can do nothing but make wrapped SecretIDs, and ends without renewal.
    bao policy write deployer - > /dev/null << 'POLICY'
path "auth/approle/role/oath/secret-id" {
  capabilities = ["create", "update"]
  min_wrapping_ttl = "1s"
}
POLICY
    (umask 077 && bao token create -orphan -policy=deployer -period=24h -field=token > /deployer/token)
    bao token revoke -self > /dev/null
fi

BAO_TOKEN="$(cat /deployer/token)"
export BAO_TOKEN
echo 'OpenBao is ready'
while true; do
    bao token renew > /dev/null
    for folder in /credentials/*; do
        bao write -f -wrap-ttl=2m -field=wrapping_token auth/approle/role/oath/secret-id > "$folder/next"
        # The volume belongs to one replica, which reads it as another user.
        chmod 644 "$folder/next"
        mv "$folder/next" "$folder/wrapped-secret-id"
    done
    sleep 15
done
