# receptor

The two languages in which a verifier asks for credentials: DCQL and DIF Presentation Exchange 1 and 2.

It decides what fits a query. It doesn't read, sign or present credentials: the caller describes each
one as a `receptor.Credential` (id, `ClaimFormat`, claims as JSON, type, key binding and algorithm
facts, trusted authorities, and the claims that can be disclosed one by one).

## DCQL (`receptor.dcql`)

- `parse(value, limits) -> Query`, `parse_text(text, limits) -> Query`
- `match_credentials(query, credentials, limits) -> QueryResult`
- `QueryResult.match_of(query_id)`
- `select_credentials(result, credentials, unusable) -> Vec<Selected>`: the default selection
- `check_presentation(query, presented, limits) -> QueryResult`: the verifier's check

## Presentation Exchange (`receptor.pex`)

- `parse(value, limits) -> Definition`, `parse_text(text, limits) -> Definition`
- `Definition.validate()`
- `match_credentials(definition, credentials, limits) -> CredentialsForRequest`
- `select_credentials(request) -> Vec<Selection>`
- `prepare_submission(definition, selections, credentials, id, location, limits) -> PreparedSubmission`
- `parse_submission(value, limits) -> Submission`, `Submission.validate(limits)`, `Submission.to_json()`
- `check_submission(definition, submission, presented, location, limits) -> Vec<CheckedDescriptor>`

## Shared

- `ClaimFormat.name()`, `ClaimFormat.parse(name)`, `ClaimFormat.presented_as()`
- `value_at(root, path)`
- `receptor.jsonpath.parse(text, limits) -> Path`, `Path.query(root, limits)`

Every entry point takes `receptor.Limits`; `receptor.Limits {}` gives the defaults. A request beyond a
limit fails with `Fault.TooMuch`.

`work` (2,000,000 steps a call) bounds the whole of a call: claims visited, paths followed, values
compared and copied, results made and bytes read by patterns. It is what stops queries whose parts
multiply, such as claim sets or descendant paths over large claims. The other limits bound one thing
each, such as `credentials`, `queries`, `filters` and `patterns`.

The default covers the query of the timing test below over about 5,000 credentials. A caller with a
larger wallet, or with queries of many parts, must raise `work`.

## JSONPath

It behaves as `@astronautlabs/jsonpath` 1.1.2, without what runs code. Refused:

- script expressions `(..)`
- filter expressions `?(..)`
- `..` before a slice or a union

## Filters (JSON Schema)

Keywords are applied as Ajv does with `ajv-formats`. `$ref` works as `#` or `#/..` into the same
filter; recursion ends at the depth limit.

Patterns come from strangers. They can't take forever, for these reasons:

- The engine of `pkg/regex` never backtracks, and compiles within a budget of 16,384 nodes. It
  refuses a larger pattern.
- A pattern has at most 1,024 bytes, a definition at most 64 patterns, and a matched text at most
  65,536 bytes.
- Each match is charged to `work`: the bytes of the text, times an estimate of the number of states
  when the engine can't build a deterministic automaton.

A definition whose filter needs one of the following is refused when the filter is applied, so that a
filter is never looser than the verifier wrote it: other references, `$dynamicRef`, `$recursiveRef`,
`patternProperties`, `propertyNames`, `dependencies`, `dependentRequired`, `dependentSchemas`,
`if`/`then`/`else`, `unevaluatedProperties`, `unevaluatedItems`, `prefixItems`, `minContains`,
`maxContains`, patterns with back references or look around, and some formats.

## Differences from Credo 0.7.5

The first two are fixes that Credo made after 0.7.5.

- A credential is holder-bound only if it is bound to a key or to its subject, and an mdoc always is.
  The caller says which with `holder_bound`. A query refuses any other credential unless it sets
  `require_cryptographic_holder_binding: false`.
- A submission descriptor counts only if its `path` leads to one of the presentations, and, for a W3C
  presentation, its `path_nested` is exactly `$.verifiableCredential[n]`, or
  `$.vp.verifiableCredential[n]` for `jwt_vp`.
- An empty array has none of the `values` that a DCQL query asks for. `dcql` 3.0.1 counts it as a match, so a
  holder who may disclose the elements of an array one by one passes by holding back all of them. Without
  `values`, an empty array still answers a query for its elements, as in `dcql`.

## What a verifier must know

- As in pex, the `format` of a definition as a whole is not enforced. Put `format` on each input
  descriptor that must have one.
- `check_presentation` and `check_submission` take claims from presentations whose signatures, holder
  binding, issuer and revocation the caller has checked.

## Speed

A selection over 1,000 SD-JWT VCs of 20 claims, of which 100 fit, takes about 16 ms for DCQL and 3 ms
for Presentation Exchange. This includes reading the query, matching and the default selection.
Measured on an Intel i7-1355U that was busy with other work, with:

    blood test packages/receptor/src/timing_tests.blood --release --show-output

## Tests

- `dcql_oracle_tests`, `pex_oracle_tests` and `jsonpath_tests` compare with the recorded output of the
  real libraries in `testdata/`. See `NOTICE`. The `dcql` test files have no case-by-case port: the
  calls that they make were recorded from the library.
- `credo_dcql_tests` and `credo_pex_tests` are the cases of Credo's `modules/dcql/__tests__` and
  `modules/dif-presentation-exchange/__tests__`.
- `refusal_tests` are answers that a verifier must refuse.
- `limits_tests` are queries made to be expensive, and `hostile_tests` damaged input.
  `--seeds 400` searches longer.

These cases of Credo don't apply, because the package never reads, signs or presents a credential:

- `DcqlModule`: registration of dependencies.
- `DcqlService`, "cryptographic holder binding of a presentation": the caller reads the presentation
  and sets `holder_bound`.
- `DcqlSelectiveDisclosure`, "still discloses based on the payload without the disclosed paths":
  how Credo builds the SD-JWT presentation.
- `DcqlSelectiveDisclosure`, "presents a W3C VC SD-JWT as its subject, not its schema": the holder of
  the signed presentation.
- `DifPresentationExchangeService`, "selects the anoncreds W3C credential only for LDP
  presentations": the choice of the signing service.

Where a case signs and verifies, the port checks what was selected and disclosed.
