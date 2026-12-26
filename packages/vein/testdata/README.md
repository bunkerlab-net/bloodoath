# Test data

`library.json` has what `@openid4vc/openid4vp` 0.6.0 made and how it reads requests. `record.ts.txt` made it:

```sh
mkdir /tmp/vein-peer && cp record.ts.txt /tmp/vein-peer/record.ts && cd /tmp/vein-peer
bun add @openid4vc/openid4vp@0.6.0 @openid4vc/oauth2@0.6.0 @openid4vc/utils@0.6.0 jose@6.1.3
bun record.ts > library.json
```

The key is the one of RFC 7515, appendix A.3. Encryption and ECDSA are random, so another run gives other texts.

The other direction is not a test, because it needs the library. To repeat it, copy `export_tests.blood.txt` to `src/vp/export_tests.blood`, run it, and delete it again. It writes `/tmp/vein-peer/ours.json`. Then copy `verify.ts.txt` to `/tmp/vein-peer/verify.ts` and run `bun verify.ts`. On 26 December 2026 the library accepted all 36 requests, in every version and response mode and by every name, and both encrypted answers.
