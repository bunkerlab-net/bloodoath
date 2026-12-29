# hemoglobin

Camenisch-Lysyanskaya signatures, proofs of predicates, and revocation for AnonCreds.
The wire formats follow `anoncreds-clsignatures` 0.3.2 and AMCL 0.2.0 (`bn254`).
This package does not store keys, apply restrictions, or resolve identifiers.

**Do not use this unaudited cryptography to protect real data.** Secret powers use fixed-width loops.
Prime generation, conversion to decimal, and predicate decomposition take variable time. So does verification, whose values are public.
[What we checked](../../docs/crypto-review.md) and what nobody has reviewed yet is in the documentation.
The package wipes private objects, but does not guarantee erasure of compiler temporaries.

## Issue a credential

1. Give `key_pair` a `Schema`, a `NonCredentialSchema`, and a flag for revocation. Use a worker for safe prime generation.
   The result contains a `PublicKey`, a `PrivateKey`, and a `KeyProof`. `check_key` checks the bases against the proof.
2. Use `nonce` for each fresh challenge. The offer and the issuance have separate nonces.
3. Use `Values.new` for each party. `Values.known` and `Values.hidden` take decimal integers. `hash_attribute` returns
   the decimal SHA-256 value of a string. `Values.commit` takes a value and its opening for a proof of knowledge.
   A commitment does not add a signed attribute.
4. Use `LinkSecret.new` once per holder. Use `Values.link` to add it under `master_secret` on the holder side only.
5. Call `blind` with the holder values. Send the `Blinded` and `BlindProof` objects. Keep the `Factors` private.
6. Call `issue` or `issue_revocable` with the issuer's known values. For on-demand issuance, save the new accumulator
   from `Issued.delta` in the same transaction as the credential.
7. Call `process` with all holder values and the issuance nonce. For a revocable signature, supply the current
   `Registry` and `RegistryKey`. `check_signature` checks an already processed primary signature, not revocation.

## Present and verify

A `Statement` combines the schemas, public key, request, and optional registry and accumulator key.
A `Request` lists the disclosed names and the predicates on hidden values. `Predicate.p_type` accepts `GE`, `LE`,
`GT`, and `LT`. The value and threshold must fit signed 32-bit integers.

- Start with `Prover.new(["master_secret"])` to require the same link secret across credentials.
- Call `Prover.add` once per statement. `Prover.finish` consumes the builder and binds the proof to the verifier's nonce.
  Call `Prover.wipe` if you abandon the proof.
- Call `verify` with the statements in that order, the common names, the proof, and the nonce. Use the verifier's own
  statements, not statements from the holder. Read disclosed integers from `primary_proof.eq_proof.revealed_attrs`
  only after success. `Error.Invalid`, `Error.Rejected`, and `Error.Random` all mean failure.

## Revocation

`registry` returns the accumulator key, registry secret, and initial registry. Indices start at one.
Use the same capacity and issuance policy for all operations on a registry.
`update` takes issued and revoked indices and returns a `Delta`. `merge` combines consecutive deltas.
The caller tracks which indices are active. Do not issue or revoke an index twice.

`tails` returns the version 2 binary file. Verify its published hash before use.
`witness` builds a witness from a cumulative delta. `update_witness` applies a later delta to a witness.

## Data and limits

- Public objects use `std.json.encode` and `std.json.decode`. Map order and projective coordinates are not canonical.
  For the Rust test vectors and the recorder, see [testdata](testdata/). All keys there are public test material.
- `PrivateKey`, `RegistrySecret`, `LinkSecret`, `Factors`, and `Values` each have `encode`, `decode`, and `wipe`.
  The JSON bytes use `std.crypto.Secret<Vec<u8>>`. Wipe the bytes and each linear object separately.
  Supply `std.sys.Random` for generation, signatures, blinding, primality checks, and proof construction.
- Limits: 125 names per schema, 125 predicates per request, 64 credentials per proof, 256-bit attribute magnitudes,
  and 100,000 registry entries. Tails files reside in memory. Set a request size limit before JSON decoding.
- The verifier requires the modern revocation proof that binds `m2` to the primary proof. It does not accept the
  optional legacy mode with a separate `x_list.m2`. A supplied registry always requires a non-revocation proof.

## Stricter than Credo 0.7.5

`check_key` and `blind` want a proof for every base of a definition, also for the one of the link secret. The Rust library
lets that one be absent, for definitions of its first versions. A malicious issuer could then calculate the link secret
from a holder's request. All recordings of anoncreds-rs 0.2.3 and Credo 0.7.5 have the proof.
