# Test data

## OpenID4VP

`library.json` has what `@openid4vc/openid4vp` 0.6.0 made and how it reads requests. `record.ts.txt` made it:

```sh
mkdir /tmp/vein-peer && cp record.ts.txt /tmp/vein-peer/record.ts && cd /tmp/vein-peer
bun add @openid4vc/openid4vp@0.6.0 @openid4vc/oauth2@0.6.0 @openid4vc/utils@0.6.0 jose@6.1.3
bun record.ts > library.json
```

The key is the one of RFC 7515, appendix A.3. Encryption and ECDSA are random, so another run gives other texts.

The other direction is not a test, because it needs the library. To repeat it, copy `export_tests.blood.txt` to `src/vp/export_tests.blood`, run it, and delete it again. It writes `/tmp/vein-peer/ours.json`. Then copy `verify.ts.txt` to `/tmp/vein-peer/verify.ts` and run `bun verify.ts`. On 26 December 2026 the library accepted all 36 requests, in every version and response mode and by every name, and both encrypted answers.

## OpenID4VCI

`library-vci.json` has the requests that the wallet of `@openid4vc/openid4vci` 0.6.0 sent to an issuer of ours, and the status of each answer. `src/vci/library_tests.blood` sends them again. To record them, the two talk through files:

```sh
mkdir -p /tmp/vci-peer/bridge && cp wallet.ts.txt /tmp/vci-peer/wallet.ts
cp bridge_tests.blood.txt ../src/vci/bridge_tests.blood   # and add "bridge" to `cases_of` in kit_tests.blood
(cd /tmp/vci-peer && bun add @openid4vc/openid4vci@0.6.0 @openid4vc/oauth2@0.6.0 @openid4vc/utils@0.6.0 jose@6.1.3)
blood test packages/vein -k "vein.vci.bridge"             # and `bun wallet.ts` as soon as `bridge/ready` is there
```

It writes `/tmp/vci-peer/library-vci.json`. The `GET` requests and the private key were taken out, because the test doesn't use them. On 26 December 2026 the library read every answer: offers, metadata, tokens, a refreshed token, nonces, credentials for `proof` and `proofs`, deferred credentials, notifications, and the request for a presentation.

`library-issuer.json` has the answers of an issuer that was made with the same library, and `library_tests` gives them to our wallet. `issuer.ts.txt` is that issuer. It also checks each request of our wallet, and fails if one is wrong. It is recorded in the same way, with `issuer_bridge_tests.blood.txt` and the case `issuer bridge`: start `bun issuer.ts` first, then the test, and it writes `/tmp/vci-peer/library-issuer.json`. On 26 December 2026 it accepted all requests: a pre-authorized code with a transaction code, PAR with PKCE, DPoP for every token, credential requests of 1.0 and of draft 11, a deferred credential, and notifications.

`other-issuers.json` has what Animo, MATTR and walt.id answered in 2024. It comes from Credo 0.7.5 (Apache-2.0), `packages/openid4vc/src/openid4vc-holder/__tests__/fixtures.ts`.

The private keys in these files are the one of RFC 7515, appendix A.3, and the one of Credo's test.
