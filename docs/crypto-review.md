# Review of the cryptography

December 2026, on `packages/hemoglobin` and `packages/clot` with Blood 0.0.26 on x86-64.

**This is not an audit.** The project checked its own code with tools and language models. No cryptographer has read it. The warning in the README stays: do not protect anything real with Bloodoath.

**Nobody has reviewed `hemoglobin` line by line.** Two models were asked to, and both declined. A person who knows Camenisch-Lysyanskaya signatures and pairings has to do it.

## What we want to withstand

| Who | Can | Must not be able to |
| --- | --- | --- |
| A stranger on the network | Send any bytes to any public path, and measure how long an answer takes | Forge a signature, credential or token, decrypt a message, learn a key, or crash the process |
| An issuer, holder or verifier who cheats | Follow the protocol with false values | Prove a claim nobody signed, use a revoked credential, or link two proofs that share no disclosed value |
| Another process on the same machine | Measure time precisely | Learn a private key |

Outside of this review: whoever controls the process, its memory or OpenBao, attacks that need physical access, and flaws in Blood's `std.crypto` and `tls`.

## Where the algorithms come from

- `hemoglobin` follows the Rust library `anoncreds-clsignatures` 0.3.2, which Credo uses, byte for byte. Its curve is `bn254` of AMCL 0.2.0.
- `clot` follows published standards: RFC 8017 (RSA), RFC 6979 and SEC 1 (ECDSA), RFC 8032 (Ed448), FIPS 204 (ML-DSA), RFC 9180 (HPKE), RFC 3394 and 5649 (key wrap), RFC 7515 to 7518 (JOSE), RFC 5280 (certificates). Its README says which parts are ours and which are Blood's.

## What we checked

### The same answers as other libraries

| Package | Compared with | Cases | Different |
| --- | --- | --- | --- |
| `hemoglobin`, arithmetic, curve and pairing | `anoncreds-clsignatures` 0.3.2 | 2,995,659 | 0 |
| `hemoglobin`, damaged messages of the protocol | The same | 26,000 | See below |
| `clot`, 13 operations | OpenSSL and libsodium | 990,000, of which 352,535 must be refused | 0 |

A damaged message has one field that is changed, removed, repeated or exchanged with another one. Our code never crashed on one. The Rust library panicked on 881.

- We accepted 8 that Rust refuses, all with revocation index 0. That is finding 1, now fixed.
- We accepted 13 more in the one function that was tested, because it does not look at the field `ur`. Issuing reads that field and refuses them.
- We refused 219 that Rust accepts, such as numbers with leading zeros or above their modulus.

Both comparisons noticed answers that we falsified on purpose.

### Carries and reductions, proved

The solver Z3 5.5.0 proved 84 statements about the 64-bit arithmetic, for every possible input: the rows of a product, both Montgomery reductions, squares, the arithmetic modulo the primes of secp256k1, curve 25519 and P-256, and signed addition. They say that no carry is lost, that the result has the right residue, and that one last subtraction is enough. 12 variants with a mistake built in were refuted, as they should be.

The proofs are about a translation of the code into formulas, made by hand. They treat a product of two words as an unknown number within its bounds. The final subtraction is proved for up to 10 words, and wider numbers repeat the same step. Not covered: modular inverses, the arithmetic of Ed448, P-521 and ML-DSA, and everything above single field operations.

Blood's own `requires` and `ensures` are checked while the program runs, and are not proofs.

### Time that depends on a secret

We marked every secret as undefined in Valgrind, which then reported each branch and each memory address that depends on one, in a release build. A function that leaks on purpose was reported both ways. After the fixes, no power, curve operation, Montgomery reduction, or addition or multiplication of signed numbers in `hemoglobin` depends on a secret.

A proof such as "older than 18" writes the distance between the value and the limit as four squares. The search for them took between 30 ns and 10 µs, depending on the distance, and the verifier chooses the limit. We estimate that a few hundred measured proofs could have shown the worst distances. The search now goes through the same steps for each number, and takes about 14 µs of a proof of 13 ms. Two runs over 800 distances did not agree on which ones are slower, and Valgrind reports nothing in the search. A test checks that its fixed length is enough for every number.

Reading a hidden value from its decimal text took 36 ns for one digit and 247 ns for 77. It now reads as many digits as the largest value has, and takes about 270 ns for each, with differences below 0.2 ns. Keys, link secrets and signatures are read in the same way. Which bytes of the text it reads still depends on the length.

This is left:

| Where | What the time tells |
| --- | --- |
| `hemoglobin`, holder: a proof such as "older than 18" that is refused | That the claim is false, or that the value has more than 32 bits. The verifier gets no proof then |
| Holder: reading a stored credential, which is JSON | How long its text is. Decoding one value takes about 1 ns longer for 10 digits than for 1, and 20 ns longer for a text, which is stored as a hash of 77 digits |
| `hemoglobin`: writing a new secret as decimal text | Whether the random number happens to be short |
| `hemoglobin`, issuer: searching for primes | How many candidates were thrown away |
| `clot`: decryption, unwrapping, loading a key | Whether the message or key is valid, and how long the message is |
| `clot`: ECDSA and ML-DSA signatures, making a key | How many random candidates were thrown away |

The machine code of Blood 0.0.28 reports the same places in our code as that of 0.0.26.

This says nothing about generating RSA keys, about arm64 or other builds, or about instructions that take a variable time by themselves.

### `clot` read against its standards

A language model (GPT 6.3 Astra) read all of `clot` against the standards above, and found six things. We checked each one ourselves.

## Findings

| | Finding | Severity | State |
| --- | --- | --- | --- |
| 1 | `hemoglobin` accepted a revocable credential with index 0, which no registry has | Low | Fixed |
| 2 | `hemoglobin` added and multiplied signed numbers with branches on the sign and size of secrets | Medium | Fixed, in two steps: the first one left the branches on signs and on zero |
| 3 | `hemoglobin` took the width of the issuer's secret group order from its value | Low | Fixed |
| 4 | `clot` signed and checked HS256, HS384 and HS512 tokens with secrets shorter than RFC 7518 allows | Medium | Fixed |
| 5 | `clot` took longer to load an elliptic curve key without leading zero bytes than one with them | Low | Fixed |
| 6 | `clot` refused a token whose header says `"b64": true`, which is the default | Low | Fixed |
| 7 | `clot` did not wipe a copy of an X25519 result and of HPKE nonces | Low | Fixed |
| 8 | `clot` counts a CA at the start of a chain for the path length, and RFC 5280 does not | Low | Kept. Credo does the same, and it is the stricter rule |
| 9 | `clot` compares names of issuers as exact text, and RFC 5280 ignores upper and lower case | Low | Kept. Credo does the same, and it is the stricter rule |
| 10 | A generated RSA key can have a private exponent above the limit in FIPS 186-5 | Low | Kept. RFC 8017 allows it, and Bloodoath does not claim to follow FIPS |
| 11 | `hemoglobin` took longer to prove "older than 18" for some values than for others. The Rust library searches in the same way | Medium | Fixed |
| 12 | `hemoglobin` took longer to read a hidden value with more digits | Low | Fixed. The stored text itself still has a length |

## Quantum computers

On 2 December 2026 the NSA advised to move to post-quantum cryptography immediately. Its suite CNSA 2.0 is binding for National Security Systems of the United States only: ML-KEM-1024, ML-DSA-87, AES-256, and SHA-384 or SHA-512.

| Use | Algorithms | Against a quantum computer |
| --- | --- | --- |
| Agreeing on a key for DIDComm, encrypted OpenID4VC messages and mdoc responses | X25519, P-256, P-384, P-521 | **Broken, also for messages recorded today** |
| TLS | X25519, P-256, P-384 | **Broken, also for connections recorded today.** Blood 0.0.28 has no ML-KEM |
| AnonCreds | RSA of 2048 bits and the pairing curve bn254 | Broken: signatures and revocation can be forged. No replacement is standardized |
| Signatures | ES256, ES384, ES512, ES256K, EdDSA, RS256, PS256 | Broken: they can be forged once such a computer exists |
| Signatures | ML-DSA-44, ML-DSA-65, ML-DSA-87 | Safe. `clot` has them, but Credo 0.7.5 does not, and `spleen` does not store such keys yet |
| Encryption and hashes | AES-256, XChaCha20-Poly1305, SHA-256, SHA-384, SHA-512 | Safe. AES-128 has less of a margin |

What was recorded today can be read later, so agreeing on keys comes first. We have to wait for two others: Blood's `tls` for `X25519MLKEM768`, and DIDComm, OpenID4VC and Credo for a standard that both sides understand.

## Still to do

- A cryptographer reads `hemoglobin`, then `clot`.
- Repeat the timing check on arm64, and with each new version of Blood, since the compiler decides what becomes a branch.
