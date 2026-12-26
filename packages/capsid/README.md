# capsid

Mobile documents (mdoc, ISO/IEC 18013-5): issuing, showing and checking them, with COSE, and the protocol
`org-iso-mdoc` of the Digital Credentials API. It does what `modules/mdoc` of Credo 0.7.5 does, and what
`@owf/mdoc` 0.8.1 does below it.

The cryptography is not audited. Don't protect anything real with it yet.

## Issue and store

```blood
let draft = capsid.Draft {
    doc_type: "org.iso.18013.5.1.mDL",
    spaces: [capsid.Elements { space: "org.iso.18013.5.1", items: [("family_name", .Text { v: "Doe" }), ("birth_date", capsid.full_date("1990-01-31")?)] }],
    device_key, valid_until: now_ms + 30 * 86_400_000,
}
let mdoc = capsid.Mdoc.issue(tenant, draft, issuer_key, [certificate], now_ms)?
let record = capsid.MdocRecord.new([(mdoc, device_key_ref)])?
let _ = marrow.record.create(tenant, plasma.new_id()?, record)?
```

- `chain[0]` must be the certificate of `issuer_key`. Everything is signed by `spleen.Keys`.
- `value_from_json` makes values from JSON. Texts stay texts, so use `full_date` and `date_time` for dates.
- `MdocRecord` can have several copies of one credential. `use_instance` takes one out, by the rules of Credo's
  `CredentialMultiInstanceUseMode`, and gives no copy to two requests.
- `Mdoc.describe` gives the type, the elements as JSON, the algorithms and the authority key ids, for a package that
  decides which credential fits a query. Byte strings are base64url and dates are texts.

## Show

| Function | For |
| --- | --- |
| `DeviceResponse.present` | One credential and the elements that a DCQL or Presentation Exchange query selected |
| `DeviceResponse.answer` | A `DeviceRequest`, with several documents, chosen elements, values that the device signs, or a MAC |

Both need a `SessionTranscript`, and its table of functions says which one belongs to which protocol. Only chosen
elements leave the wallet.

## Check

```blood
let report = response.verify(transcript, [capsid.Trust { issuance: [root] }], capsid.Moment { now_ms }, status)
if !report.is_valid() { show(report.checks) }
```

- A `Report` has every check with its result, and the names are those of the library. A check that can't be made
  failed. `Warning` is not a reason to refuse.
- `Mdoc.verify` checks a credential alone, for example when a wallet receives it. It does not say who holds it.
- `DeviceResponse.verify` does not compare the answer with the question. Use `DeviceRequest.match_response`, or DCQL.
- `DeviceResponse.verify_nearby` also takes documents with a MAC. It needs the reader's private key.
- `status` is a function of the caller that reads revocation lists. It gets the entry of the document and the
  authorities that the list must lead to. It returns the certificates of whoever signed the list, because only the
  issuer may, or an authority in `Trust.status`. It is not called if the issuer's signature is wrong. `no_status`
  refuses every document that names a list.

## Digital Credentials API

| Side | Function |
| --- | --- |
| Verifier | `create_dc_api_session`, `verify_dc_api_response`, `delete_dc_api_session` |
| Wallet | `resolve_dc_api_request`, `Resolved.respond` |

- The session is a `MdocVerificationSessionRecord` in the database, so any replica can take the answer. An answer
  counts once: the second one fails with `WrongState`, also if two replicas get it at the same time.
- `origin` must come from the browser or from the application's own settings, never from the other side.
- Each change of a session writes the event `Mdoc.VerificationSessionStateChanged`, in the same transaction.
- The key of a session is deleted when the session ends, or a minute after it expires. Credo keeps it until somebody
  deletes it. The application takes the kinds in `errands()` from the outbox and gives each to `work`. The records stay.
- If the key service or the database does not answer, `verify_dc_api_response` fails and the session still waits.
  Every other failure ends it.

## Input from strangers

Documents have at most 8 MiB, 32 levels, 65,536 items in one encoded structure, 64 documents and 2,000 elements.
Keys that are there twice, trailing bytes and unknown critical COSE headers are refused. What is signed or hashed
keeps the bytes in which it came.

## Different from Credo

- `Mdoc.issue` does not write the id of the issuer's key into the document. Later versions of the library stopped that.
- P-384 and P-521 work. The library 0.8.1 knows them only by the misspelled names `p-384` and `p-521` in a JWK.
- Device MACs work, by RFC 9052 and annex D. Credo refuses them. The library 0.8.1 leaves a field out of what it
  authenticates, so its MACs and those of others don't fit.
- More checks: whether the certificate allows its key to sign, whether the security object has a known version, and
  whether documents that name no list say so. The profile of the certificate, a request without a signature, and
  elements that nobody asked for are warnings.
- A record with several copies counts as usable in the mode `New` as long as it has a second copy. Credo looks only
  at whether the first one is unused.
- A reader that can't be trusted is in the report of `resolve_dc_api_request`, and `respond` then refuses.
- Failures that are not the wallet's fault do not end a session.

## Not here

- Engagement by QR code or NFC, Bluetooth, and the encryption of a session nearby (ISO 18013-5, 9.1.1). Callers bring
  the encoded engagement for the transcript.
- Fetching and reading status lists and identifier lists.
- `DeviceRequestInfo` and other additions of the second edition to requests. They are skipped when read.
- Checking whether certificates were revoked (CRL).
- Secp256k1 and Brainpool curves for signatures of documents, and X.509 profiles besides that of document signers.

## Tests

`blood test packages/capsid` runs on SQLite, and `scripts/test-marrow.sh` also on PostgreSQL. `NOTICE` lists where the
vectors come from. The library also checked documents that this package made, in a container with its versions from
Credo's lock file. That script is not here, because Bloodoath has only Blood code. `demo/assay` will repeat it with Credo.

These cases of Credo's `modules/mdoc/__tests__` have no test here, or another one:

- The order of `getTrustedIssuersForVerification`, the older callback and the configured certificates. Callers pass one
  function or list for trust, so there is no order.
- `can create and verify mdoc with legacy certificate format`: there is only one format.
- The cases with status lists use answers of a function and not real lists, because `serum` reads those.
- `rejects device MAC authentication`: MACs work here.
- The two texts from ISO 18013-5 in `mdoc.fixtures.ts`: parts of them are missing, and no test of Credo uses them. The
  examples of annex D take their place.

Signatures of issuers with RSA keys, and the transcript for a website (ISO 18013-7, annex A), were not compared with
vectors of others.
