# helix

JSON-LD 1.1 and RDF Dataset Canonicalization, so that linked data proofs can be made and checked. It replaces `@digitalcredentials/jsonld`, `rdf-canonize` and the hashing of `jsonld-signatures`.

It follows [JSON-LD 1.1 Processing Algorithms and API](https://www.w3.org/TR/json-ld11-api/), [JSON-LD 1.1 Framing](https://www.w3.org/TR/json-ld11-framing/) and [RDFC-1.0](https://www.w3.org/TR/rdf-canon/), whose older name is URDNA2015. It uses no network, no clock and no database.

## Functions

| Function | Gives |
| --- | --- |
| `expand(move document, options)` | The document with IRIs for all names, as an array |
| `compact(move document, context, options)` | The document in the terms of a context |
| `frame(move document, move pattern, options)` | The document in the shape of a frame |
| `to_rdf(move document, options)` | A `Dataset` of quads |
| `canonize(move document, options)` | Canonical N-Quads. This is what a signature covers |
| `digest(move document, options)` | The SHA-256 or SHA-384 of `canonize` |
| `canonicalize(dataset, options)` | Canonical N-Quads and the new labels of the blank nodes |
| `read_quads(text, limits)`, `write_quads(dataset)` | N-Quads to and from a `Dataset` |
| `bundled(url)`, `bundled_urls()` | The contexts that Credo compiles in |

Documents are `std.json.Value`. A call consumes them, because it sorts their members in place instead of copying them. `expand_text`, `compact_text`, `frame_text`, `to_rdf_text`, `canonize_text` and `digest_text` take and give JSON text (`to_rdf_text` gives N-Quads).

```blood
provide { helix.Contexts.Bundled } {
    let hash = helix.digest_text(credential, helix.Options { dialect: .Credo })?
}
```

Every call fails with `helix.Fault`. `Fault.code()` gives the names of errors that JSON-LD defines.

### Remote contexts

A context that is an address comes from the service `Contexts`, which has one function: `load(url: str) -> str fails { Missing }`. It gives JSON text. The layer `Contexts.Bundled` knows Credo's contexts only. A layer that loads others can stand above it:

```blood
pub layer Contexts.Fetched: helix.Contexts needs { helix.Contexts, Cannula } { .. }
```

Each call loads an address once. Anything that lasts longer than a call is the layer's work.

### Prepared contexts

A credential uses a few terms of a context that defines a hundred, and reading the context used to take most of the time of a proof. So the compiler processes Credo's 21 contexts and the contexts inside of them, with the same steps that a call uses, and the program contains the finished definitions (`src/built.blood`). Nothing is prepared at start or during a request.

This is no cache. The definitions are constants, follow from the source alone, and never change or grow. A context from a caller or from the network is read again in each call.

A call uses a prepared definition only if the plain steps would give the same:

- `Contexts` still decides what an address means. Its text must be equal to the built-in one, and the address must have no fragment.
- The active context below must give the same answer for each name that the definition does not have itself, and must have no term with a colon in its name.
- The definition must not change a protected term.
- The limits must allow all that the plain steps would spend. A prepared context counts as much as one that was read.

In any other case the plain steps run, and give the result or the error. Tests compare both ways for each context, for all pairs, inside and between other contexts, and at the limits.

## Safe mode

JSON-LD drops what it does not understand: a property without a definition, or a relative identifier. A signature would then cover less than a reader sees. In safe mode this is an error, `Fault.Lossy`, with the library's name for it. `Options.safe` has the library's defaults: on for `to_rdf`, `canonize` and `digest`, and off for the other calls.

| Call in Credo 0.7.5 | Options | Safe |
| --- | --- | --- |
| `canonize` of the document and of the proof options, in `LinkedDataSignature` of `jsonld-signatures` | `base: null`, `URDNA2015` | Yes |
| `compact` to security v2, in `getProofs` (`jsonldUtil.ts`) | `compactToRelative: false` | No |
| `compact` and `expand` of types, in `getTypeInfo` (`jsonldUtil.ts`) | | No |
| `compact` of a proof, in `deriveProof.ts` | `compactToRelative: false` | No |
| `expand`, in `getExpandedTypesForCredential` (`W3cJsonLdCredentialService.ts`) | | No |
| `compact` to credentials v2, in `W3cV2DataIntegrityContextValidator.ts` | `compactToRelative: false` | No |
| `frame` of a DID document, in `documentLoader.ts` and in `ControllerProofPurpose` of `jsonld-signatures` | `@embed: @never`, `id` | No |

Safe mode here also refuses three things that the library lets through:

- A name that occurs twice in an object. JSON readers disagree on which one counts. This is an error without safe mode too.
- A whole number that a double can't hold, such as `9007199254740993`. The signature would cover `9007199254740992`.
- An empty `@id` without a base. The library leaves the statement out without a word.

## Dialects

Credo's library differs from the specifications in the text that it signs. `Options.dialect` chooses. **Use `.Credo` for `Ed25519Signature2018` and `Ed25519Signature2020`**, which have to work with Credo, and `.Standard` for what says RDFC-1.0. Both give the same text for all of Credo's example credentials.

| | `.Standard` | `.Credo` |
| --- | --- | --- |
| Control characters in a literal | `\b`, `\t`, `\f`, `\u0001`, `\u007F` | As they are, except line feed and carriage return |
| A string with the type `xsd:double`, like `"0.50"` | `"0.50"` | `"5.0E-1"`, and an error if it is no number |
| Lines with characters above U+FFFF | Sorted by code point | Sorted as UTF-16 |
| Quads that occur twice | Kept once | Kept |
| IRIs with `{`, `}`, <code>&#124;</code>, `^`, a backquote or two `#` | Refused | Allowed |
| Whole numbers above 2^53 | Exact digits only | Also the digits that JavaScript writes |
| Numbers that JavaScript writes without a point, like `1e-7` | `"1.0E-7"` | Refused. The library signs the integer 0 for each of them |

## Limits

`Options.limits` has all of them, with defaults for documents from strangers. Reaching one is `Fault.TooMuch`.

| Limit | Default | Bounds |
| --- | --- | --- |
| `depth` | 64 | Nesting of documents, contexts and framed output |
| `values` | 200,000 | JSON values read and framed |
| `text` | 16 MB | Input, and text made from terms and IRIs |
| `context_text`, `contexts`, `chain` | 1 MB, 32, 10 | Size, number and nesting of remote contexts |
| `terms`, `layers` | 300,000, 256 | Definitions made, and contexts on top of each other |
| `nodes`, `quads` | 100,000, 200,000 | The graph |
| `steps`, `recursion` | 100,000, 512 | Work for blank nodes that look alike |

A graph that is made to take forever fails after about 50 ms in a release build. The default of `recursion` refuses a document with the same list of more than about 500 items twice. It needs about 0.5 MB of stack in a release build and up to 2 MB in a test build. Raise it only for a thread that has more. Names from a document are kept in sorted structures, so no choice of names makes a lookup slow.

## Test suites

All tests that are for JSON-LD 1.1 run with `blood test`, and all of them pass. `testdata/` has them whole. Arrays are compared in order, which is stricter than the suites ask for.

| Suite | Tests | Run | Passed | Skipped |
| --- | --- | --- | --- | --- |
| JSON-LD expand | 389 | 371 | 371 | 18 |
| JSON-LD compact | 247 | 234 | 234 | 13 |
| JSON-LD toRdf | 468 | 449 | 449 | 19 |
| JSON-LD framing | 92 | 90 | 90 | 2 |
| RDFC-1.0 | 86 | 86 | 86 | 0 |

The skipped tests have one reason: they are for processing mode `json-ld-1.0`, which this package does not have and Credo does not use.

- expand: `t0026`, `t0038`, `t0071`, `t0075`, `t0115`, `t0116`, `tc029`, `tep02`, `ter02`, `ter03`, `ter21`, `ter24`, `ter32`, `ter42`, `tes01`, `tpi01`, `tso01`, `ttn01`
- compact: `t0038`, `t0075`, `t0106`, `te001`, `tep05`, `tep07`, `tep10` to `tep15`, `tp001`
- toRdf: `t0118`, `tc029`, `te014`, `te026`, `te038`, `te071`, `te075` (also generalized RDF), `te115`, `te116`, `tep02`, `ter02`, `ter03`, `ter21`, `ter24`, `ter32`, `ter42`, `tpi01`, `tso01`, `ttn01`
- framing: `t0010`, `t0059`

Other tests compare with the real library: Credo's example credentials, presentations and DID documents through every call in the table above, made-up documents with numbers, control characters and random graphs of blank nodes, and safe mode on the inputs of the toRdf suite. For five of those inputs the library breaks the specification, and this package follows the suite: `tc037`, `tc038` (contexts on aliases of `@nest`), `ter54`, `ter56` (invalid documents that it accepts) and `tli12` (an IRI with `<>` in it).

Credo's examples for `eddsa-jcs-2022` fail in `canonize`, here and in the library, because they use types that no context defines. That suite does not canonicalize RDF.

## Not supported

- Processing mode `json-ld-1.0`, and `@embed` with `@first`, `@last` or `@link`.
- Flattening, RDF to JSON-LD, generalized RDF, JSON-LD in HTML, and loading a document by its address. Credo calls none of them.
- `getValues` and `addValue`, which are not JSON-LD.

## Known weaknesses

- Nobody has audited this package.
- A number has at most the precision of a double, as JSON-LD wants. Digits behind the point that a double can't hold are rounded without an error.
- Compaction differs from the text of the specification in two places, and both keep data that would be lost: types are compacted in the context of their property, and a typed value keeps its `@index` when the container does not say it.
- Framing turns the text `@null` into null, as the specification says, also where a document has it as a value.
- In frames, a pattern for a property matches by the values inside of it, as the specification says. The library only looks whether the property is there.
