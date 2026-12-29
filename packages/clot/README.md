# clot

The cryptography of Bloodoath: keys, signatures, encryption, tokens and certificates. It has no state and no I/O of its own. Callers provide the random source and pass the time as a number.

It started as a copy of the package of the same name in [Hemlock](https://github.com/bunkerlab-net/hemlock).

Nobody has audited this package. Do not protect anything real with it until an independent audit has passed. [What we checked ourselves](../../docs/crypto-review.md) is a start.

## Names

| Name | Meaning |
| --- | --- |
| `Platelet` | A public key: RSA, P-256, P-384, P-521, secp256k1, Ed25519, Ed448, X25519 or ML-DSA |
| `Thrombin` | A private key. Linear, so the compiler makes the owner call `wipe` |
| `Factor` | A shared secret for HMAC or symmetric encryption. Linear too |
| `Seal` | A signature algorithm, such as `ES256` |
| `MlDsa` | One of the three sizes of ML-DSA |
| `Pedigree` | What a certificate or a certificate request says besides names, dates and key |
| `Drip` | HMAC_DRBG, the internal random generator |
| `Ring` | Internal arithmetic modulo an odd number |

`Curve`, `Certificate`, `CertificateRequest`, `Crl`, `Extension`, `Jwk`, `Jws`, `Jwe`, `Hpke`, `Oaep`, `Wrapping` and `Cipher` keep their usual names.

## What to call

### Keys

- Make a private key: `Thrombin.generate_rsa`, `generate_ec`, `generate_ed25519`, `generate_ed448`, `generate_x25519`, `generate_ml_dsa`.
- Read and write one: `Thrombin.from_der`, `from_pem` and `from_jwk`, `to_pkcs8`, `to_pem`, `to_traditional` and `to_traditional_pem`. PKCS#8, PKCS#1 and SEC1 are recognized by their content.
- Read and write a public key: `Platelet.from_spki`, `from_pem`, `from_multikey`, `ec`, `rsa`, `ed25519` and so on, `to_spki`, `to_pem`, `to_multikey`, `point`, `compressed_point`, `rsa_numbers`. Compressed points are accepted wherever a point is read, except in a JWK, which has none, and in HPKE.
- `Jwk.from_json` and `to_json`, `jwks_from_json` and `jwks_to_json`. `Platelet.thumbprint` and `Factor.thumbprint` follow RFC 7638.
- `Platelet.seals` and `Factor.seals` list the algorithms that Credo uses with a key. The first one is its default.
- `to_x25519` converts an Ed25519 key, as libsodium does.

### Signatures and tokens

- `Thrombin.sign` and `Platelet.verify`, with ECDSA as `r || s`. `verify_der` takes the form of X.509. `Factor.mac` and `Factor.verify` are for HMAC.
- `JwsHeader.sign`, `sign_shared`, `Jws.parse`, `verify`, `verify_shared`. The caller names the allowed algorithms on every check, and `none` does not exist.
- `JweHeader.encrypt`, `encrypt_shared`, `Jwe.parse`, `decrypt`, `decrypt_shared`: `dir`, `A128KW`, `A192KW`, `A256KW`, `RSA-OAEP`, `RSA-OAEP-256` and the `ECDH-ES` family, with AES-GCM, AES-CBC-HMAC, `C20P` and `XC20P`.
- `JweHeader.encrypt_to`, `encrypt_from`, `Parcel.parse` and `Parcel.decrypt`: JWE for several recipients in the general JSON form, for DIDComm v2. `encrypt_from` uses `ECDH-1PU+A256KW` with a CBC cipher, which proves to the recipients who sent it. `encrypt_to` is anonymous. The flattened JSON form is not supported.

### Encryption without a token

- `Cipher.encrypt` and `Cipher.decrypt`: every content cipher of JWE, with the tag on its own.
- `Hpke.seal`, `open`, `sender` and `recipient`: base mode of RFC 9180 for `HPKE-0`, `HPKE-3` and `HPKE-7`, for one message or a series.
- `Thrombin.seal_box` and `open_box` are `crypto_box_easy`, and `Platelet.seal_box` and `Thrombin.open_sealed_box` are `crypto_box_seal`.
- `Platelet.encrypt` and `Thrombin.decrypt` are RSA-OAEP. `Factor.wrap_padded` and `unwrap_padded` are AES-KWP (RFC 5649). OpenBao wants both for importing a key.

### When a key service has the private key

A service that can only sign or calculate ECDH is enough for everything:

| To | Pass the raw ECDH result to |
| --- | --- |
| Open a JWE from `jwe.header.epk` | `JweHeader.derive_key`, then `Jwe.decrypt_derived` |
| Open an HPKE message from `Hpke.encapsulated` | `Hpke.open_agreed` or `recipient_agreed` |
| Open a box, or a sealed box from `sealed_box_key` | `Factor.for_box`, then `Factor.open_box` or `open_sealed_box` |

`Thrombin.shared_secret` calculates that result here. `JweHeader.encrypt_from` and `Parcel.decrypt` ask a function for it. In the same way, `Certificate.build`, `CertificateRequest.build` and `Crl.build` get the signature from a function. It may use services and fail:

```blood
let made = Certificate.build(draft, issuer_key, .ES256) { message => Keys.sign(tenant, key, .ES256, message)? }?
```

The function returns what `Thrombin.sign` would. The signature is checked before the certificate is returned.

### Certificates

- `Certificate.from_der`, `from_pem`, `chain_from_pem`, and `subject_text` and `issuer_text` in Credo's form. `name_from_pairs` and `name_from_text` make names.
- `Certificate.pedigree` reads the extensions: `subject_alt_names`, `issuer_alt_names`, `dns_names`, `urls`, `key_uses`, `purpose_ids`, `subject_key_id`, `authority_key_id`, `crl_points`, `is_authority` and `path_length`. The functions `Extension.*` write them.
- `check_chain` is `X509Service.validateCertificateChain` without revocation. The result starts with the leaf, and Credo's starts with the root.
- `Crl.examine` says whether a list revokes a certificate. It checks the signature, the issuer, the dates and the scope first. `check`, `covers` and `find` are its steps.
- `check_attestation_chain`, `verify_rsa_sha1` and `verify_der` are for the attestations of security keys.

## Where this differs from Credo

- Without `allows_non_root`, a trusted certificate at the end of the line is refused even if it is self-signed. Credo's documentation says otherwise, and its code does the same as ours.
- An extension that occurs twice breaks the certificate. Credo adds up alternative names, and fails for the others only when somebody asks.
- A revocation list with an entry that has an unknown critical extension is not used. Credo overlooks it.
- Chains of more than 16 certificates and lists of more than 10 MiB are refused.
- ES256K signatures have the smaller of the two possible `s`, because Askar accepts no other. Checks accept both.
- `to_multikey` also writes RSA, Ed448 and ML-DSA keys. Credo refuses the first and does not have the others.
- `Factor.mac` accepts keys shorter than the hash. Credo's key service does not, and `Factor.seals` says what it allows.

## What is ours and what is official

| Part | Source |
| --- | --- |
| RSA key generation and every RSA private operation | Ours |
| RSA signature verification | `tls` |
| P-256 and P-384 | `tls` |
| P-521 and secp256k1, reading compressed points, converting Ed25519 keys | Ours |
| Ed25519, X25519, HMAC, HKDF, SHA-2, BLAKE2b, Poly1305, ChaCha20-Poly1305, AES-GCM with 128 and 256-bit keys | `std` |
| Ed448 and ML-DSA | Ours, on SHAKE from `std` |
| Salsa20, and the step from ChaCha20 to XChaCha20 | Ours |
| AES-CBC, both AES key wraps and AES-192, on our own AES | Ours |
| HPKE | Ours, on the parts above |
| DER writing, PEM, key files, X.509, JOSE | Ours. Some DER readers are from `tls` |

We wrote a part only where `std` and `tls` have none or keep it private.

## How private keys are protected

- An RSA private operation works on blinded numbers with a fixed sequence of steps. The result is checked with the public key before it is released, so a calculation error returns `Fault` and not a signature that reveals the key.
- secp256k1 uses complete formulas and reads its tables in full, so the steps and the memory it touches do not depend on the key.
- Every failed decryption returns the same error, `Undecryptable`.
- Our AES has no lookup tables, so memory access does not depend on the key.
- Keys, secrets and hashes do not print themselves.

## Known weaknesses

- Constant time is a design goal, and the compiler does not promise it. In one release build for x86-64, Valgrind found no branch and no memory address that depends on a secret, except where a random candidate is thrown away and where a message or key turns out to be invalid. This covers signatures, decryption, key agreement and key wrap, but not the generation of RSA keys.
- An ML-DSA signature takes several attempts, so its time varies. The number depends on the key, the message and fresh random bytes, and FIPS 204 allows it to show. The time also depends on how many hints the finished signature has, which anyone can read in it.
- A key that was imported without its seed is stored in the expanded form, which is 2.5 to 4.9 KB.
- `std.crypto` and `tls` are pre-alpha, and their authors advise against production use.
- Wiping is incomplete. Copies can stay in registers, on the stack and in `Vec` storage that has moved. A trap ends the process without wiping, and memory is not locked against swapping.
- `Factor.expose` and everything that decrypts return bytes that the caller must protect.
- `Cipher.encrypt` and `Factor.seal_box` trust the caller to use a nonce only once.
- `check_chain` does not look at what a certificate is for, whom it names, or whether it is revoked. Without trusted certificates it only says that the chain holds together. `is_signed_by` checks one signature.
- `check_chain` wants the presented certificates in their order and uses every one of them. Credo 0.7.5 accepts any order, and a certificate that does not belong to the chain. Credo 0.8 has fixed this.
- `check_attestation_chain` follows the rules of RFC 5280 that Java follows, and is for nothing but attestations.
- `Crl.covers` does not compare the reasons in the scope of a list with those of the distribution point, as Credo does not. A caller that needs certain reasons must look at `Crl.scope`.
- Loading a private RSA key does not test whether its factors are prime, because that takes tens of milliseconds. Call `Thrombin.is_sound` on keys that somebody uploads.

## What it refuses

- RSA keys below 2048 bits, with an exponent below 65537 or above 2^33, or with more than two primes.
- `RSA1_5`, encrypted PEM files and compressed JWE (`zip`).
- Ed448 public keys of small order, the conversion of Ed25519 keys that nobody can have a private key for, and a key file with a public key that does not belong to the private key.
- Tokens and keys with base64url that is not canonical, with a JSON member that comes twice, or with elliptic curve coordinates that are not in full length. A header with `crit`.
- Certificates with SHA-1 signatures, and with RSA-PSS in a form that JOSE does not have.

## What it does not have

- HPKE with a sender key or a shared password, and the other HPKE suites.
- Name constraints and certificate policies in chains. A critical one fails, and others are ignored, as in Credo.
- OCSP, delta lists and indirect lists. Credo does not check these either, but it can write entries for indirect lists, and this cannot.
- Alternative names of the kind `otherName`, such as GUIDs. They are left out when reading.
- Fetching revocation lists and keeping them in a cache.

## Tests

The vectors in `src/vectors_tests.blood` are from Wycheproof and the RFCs. The keys in `src/fixtures_tests.blood` were made with OpenSSL for these tests. Those in `src/lattice_vectors_tests.blood` are a selection from RFC 8032, RFC 9881, RFC 9964, Wycheproof and NIST's ACVP, and one key from OpenSSL.

| File | Source |
| --- | --- |
| `src/curve_vectors_tests.blood` | Wycheproof for secp256k1 and for compressed points, and signatures from `tiny-secp256k1` |
| `src/cipher_vectors_tests.blood` | Wycheproof for ChaCha20, XChaCha20 and AES-KWP. The authors' vectors for RFC 9180. libsodium's test `box_easy`. Sealed boxes and converted keys from libsodium 1.0.22, called through Bun's FFI |
| `src/x509_fixtures_tests.blood` | OpenSSL 4.1.1, and the certificates in Credo's tests |
| `src/parcel_vectors_tests.blood` | DIDComm v2 messages from the tests of `didcomm-python` |

Vectors that are only in a test name their source there. Wycheproof, `didcomm-python` and Credo have the Apache License 2.0, libsodium the ISC License, and `tiny-secp256k1` the MIT License.

```sh
blood test packages/clot
blood bench packages/clot
```
