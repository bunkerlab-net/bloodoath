# Credo's functions in Oath

One row for each public function of the `*Api.ts` files in Credo 0.7.5, with the function of Oath that does the same.
The README of each package lists what it refuses although Credo 0.7.5 accepts it, and why.

Every function takes the tenant where Credo has an agent context. Constructors and `config` are left out, because Oath has
layers and values in their place.

Still missing here: the DIDComm protocols, and the ledger packages, which Oath leaves out.

## Records and tenants

| Credo | Oath |
| --- | --- |
| `GenericRecordsApi.save` | `marrow.record.create` with a `GenericRecord` |
| `GenericRecordsApi.update` | `marrow.record.save`, or `change` |
| `GenericRecordsApi.delete`, `deleteById` | `marrow.record.delete` |
| `GenericRecordsApi.findById` | `marrow.record.find` |
| `GenericRecordsApi.findAllByQuery`, `getAll` | `marrow.record.search` |
| `TenantsApi.createTenant` | `marrow.tenant.create` |
| `TenantsApi.getTenantAgent`, `withTenantAgent` | `marrow.tenant.open`. There is no agent to open or close, only a tenant to pass on |
| `TenantsApi.getTenantById` | `marrow.tenant.find` |
| `TenantsApi.findTenantsByLabel`, `findTenantsByQuery`, `getAllTenants` | `marrow.tenant.search` |
| `TenantsApi.updateTenant` | `marrow.tenant.update` |
| `TenantsApi.deleteTenantById` | `spleen.Keys.clear`, then `marrow.tenant.delete` |
| `TenantsApi.updateTenantStorage`, `getTenantsWithOutdatedStorage` | None. All tenants share one schema, which `marrow.migrate` brings up to date |

## Keys

| Credo | Oath |
| --- | --- |
| `KeyManagementApi.createKey` | `spleen.Keys.create` |
| `KeyManagementApi.createKeyForSignatureAlgorithm` | `spleen.Keys.create` with the `KeyShape` for the algorithm |
| `KeyManagementApi.importKey` | `spleen.Keys.import`, `import_shared` |
| `KeyManagementApi.getPublicKey` | `spleen.Keys.public` |
| `KeyManagementApi.deleteKey` | `spleen.Keys.delete` |
| `KeyManagementApi.sign` | `spleen.Keys.sign` |
| `KeyManagementApi.verify` | `clot.Platelet.verify`. It needs no key service |
| `KeyManagementApi.encrypt`, `decrypt` | `spleen.Keys.encrypt`, `decrypt`, and `agree` for a key agreement |
| `KeyManagementApi.randomBytes` | `std.sys.Random.bytes` |
| `KeyManagementApi.supportedBackendsForOperation` | None. OpenBao is the only backend. `spleen.place` says which engine a key goes to |

## DIDs

| Credo | Oath |
| --- | --- |
| `DidsApi.resolve` | `genome.resolve` |
| `DidsApi.resolveDidDocument` | `genome.resolve_did_document` |
| `DidsApi.create`, `update`, `deactivate` | `genome.create`, `update`, `deactivate` |
| `DidsApi.import` | `genome.import_did` |
| `DidsApi.getCreatedDids` | `genome.get_created_dids` |
| `DidsApi.findAllByQuery` | `genome.find_did_records` |
| `DidsApi.resolveCreatedDidDocumentWithKeys` | `genome.resolve_created_did_document_with_keys` |
| `DidsApi.resolveVerificationMethodFromCreatedDidRecord` | `genome.resolve_verification_method_from_created_did` |
| `DidsApi.supportedResolverMethods`, `supportedRegistrarMethods` | None. The methods are fixed, and the README of `genome` lists them |
| `WebVhApi.resolveResource` | `genome.resolve_resource` |

## SD-JWT VC and status lists

| Credo | Oath |
| --- | --- |
| `SdJwtVcApi.sign` | `serum.issue` |
| `SdJwtVcApi.present` | `serum.SdJwtVc.present` |
| `SdJwtVcApi.verify` | `serum.verify` |
| `SdJwtVcApi.fetchTypeMetadata` | `serum.SdJwtVc.fetch_type_metadata`, or `serum.fetch_type_metadata` without a credential |
| `SdJwtVcApi.fromCompact` | `serum.SdJwtVc.parse` |
| `SdJwtVcApi.store`, `getById`, `getAll`, `findAllByQuery`, `deleteById`, `update` | `marrow.record` with `serum.SdJwtVcRecord` |
| `TokenStatusListApi.createTokenStatusList` | `serum.create_status_list` |
| `TokenStatusListApi.updateTokenStatusList` | `serum.update_status_list` |
| `TokenStatusListApi.fetchTokenStatusList` | `serum.fetch_status_list` |

## Mobile documents

| Credo | Oath |
| --- | --- |
| `MdocApi.sign` | `capsid.Mdoc.issue` |
| `MdocApi.verify` | `capsid.Mdoc.verify` |
| `MdocApi.fromBase64Url` | `capsid.Mdoc.from_base64url` |
| `MdocApi.store`, `getById`, `getAll`, `findAllByQuery`, `deleteById`, `update` | `marrow.record` with `capsid.MdocRecord` |
| `MdocApi.createDcApiVerificationSession` | `capsid.create_dc_api_session` |
| `MdocApi.verifyDcApiResponse` | `capsid.verify_dc_api_response` |
| `MdocApi.getVerificationSessionById`, `findVerificationSessionsByQuery` | `marrow.record` with `capsid.MdocVerificationSessionRecord` |
| `MdocApi.deleteVerificationSessionById` | `capsid.delete_dc_api_session`, which also deletes the session's key |
| `MdocApi.resolveDcApiRequest` | `capsid.resolve_dc_api_request` |
| `MdocApi.createDcApiResponse` | `capsid.Resolved.respond` |

## W3C credentials

| Credo | Oath |
| --- | --- |
| `W3cCredentialsApi.signCredential`, `W3cV2CredentialsApi.signCredential` | `tissue.sign_credential` |
| `W3cCredentialsApi.verifyCredential`, `W3cV2CredentialsApi.verifyCredential` | `tissue.verify_credential` |
| `W3cCredentialsApi.createPresentation` | `tissue.Presentation.new` |
| `W3cCredentialsApi.signPresentation`, `W3cV2CredentialsApi.signPresentation` | `tissue.sign_presentation` |
| `W3cCredentialsApi.verifyPresentation`, `W3cV2CredentialsApi.verifyPresentation` | `tissue.verify_presentation` |
| `W3cCredentialsApi.store`, `getById`, `getAll`, `findAllByQuery`, `deleteById` | `marrow.record` with `tissue.W3cCredentialRecord` |
| `W3cV2CredentialsApi.store`, `getById`, `getAll`, `findAllByQuery`, `deleteById` | `marrow.record` with `tissue.W3cV2CredentialRecord` |
| `W3cDataIntegrityApi.createProof`, `createProofOrThrow` | `tissue.create_proof` |
| `W3cDataIntegrityApi.verifyProof`, `verifySecuredDocument`, `verifySecuredDocumentOrThrow` | `tissue.verify_proof` |
| `W3cDataIntegrityApi.verifyProofSetAndChain` | `tissue.verify_proof_set` |
| `W3cDataIntegrityApi.verifyProofDocument` | `tissue.verify_proof_document` |
| `W3cDataIntegrityApi.getSupportedCryptosuites` | None. The suites are fixed: `eddsa-jcs-2022` and `ecdsa-jcs-2019`, and what the layer `Grafts` adds |

A function of Credo that ends in `OrThrow` and one that gives a result are one function here, because a caller of Blood
chooses with `?` or `try`.

## X.509

| Credo | Oath |
| --- | --- |
| `X509Api.createCertificate` | `clot.Certificate.build` |
| `X509Api.createCertificateSigningRequest` | `clot.CertificateRequest.build` |
| `X509Api.parseCertificateSigningRequest` | `clot.CertificateRequest.from_pem`, `from_der` |
| `X509Api.createCertificateRevocationList` | `clot.Crl.build` |
| `X509Api.validateCertificateChain` | `serum.validate_chain`, or `clot.check_chain` without revocation |
| `X509Api.checkCertificateRevocation` | `serum.standing` |
| `X509Api.fetchCertificateRevocationList` | `serum.fetch_revocation_list` |

## AnonCreds

| Credo | Oath |
| --- | --- |
| `AnonCredsApi.createLinkSecret` | `antibody.create_link_secret` |
| `AnonCredsApi.getLinkSecretIds` | `antibody.get_link_secret_ids` |
| `AnonCredsApi.getSchema` | `antibody.get_schema` |
| `AnonCredsApi.registerSchema` | `antibody.register_schema` |
| `AnonCredsApi.getCreatedSchemas` | `antibody.get_created_schemas` |
| `AnonCredsApi.getCredentialDefinition` | `antibody.get_credential_definition` |
| `AnonCredsApi.registerCredentialDefinition` | `antibody.create_credential_definition`, or `register_credential_definition` if the key is elsewhere |
| `AnonCredsApi.getCreatedCredentialDefinitions` | `antibody.get_created_credential_definitions` |
| `AnonCredsApi.getRevocationRegistryDefinition` | `antibody.get_revocation_registry_definition` |
| `AnonCredsApi.registerRevocationRegistryDefinition`, `registerRevocationStatusList` | `antibody.register_revocation_registry`, which also publishes the first status list |
| `AnonCredsApi.getRevocationStatusList` | `antibody.get_revocation_status_list` |
| `AnonCredsApi.updateRevocationStatusList` | `antibody.revoke` |
| `AnonCredsApi.getCredential` | `antibody.get_credential` |
| `AnonCredsApi.getCredentials` | `antibody.get_credentials` |

## OpenID4VP

| Credo | Oath |
| --- | --- |
| `OpenId4VcVerifierApi.createVerifier` | `vein.vp.create_verifier` |
| `OpenId4VcVerifierApi.getVerifierByVerifierId` | `vein.vp.find_verifier` |
| `OpenId4VcVerifierApi.getAllVerifiers` | `marrow.record.search` with `vein.vp.OpenId4VcVerifierRecord` |
| `OpenId4VcVerifierApi.updateVerifierMetadata` | `vein.vp.update_verifier` |
| `OpenId4VcVerifierApi.createAuthorizationRequest` | `vein.vp.create_request` |
| `OpenId4VcVerifierApi.verifyAuthorizationResponse` | `vein.vp.verify_response` |
| `OpenId4VcVerifierApi.getVerifiedAuthorizationResponse` | `vein.vp.verified_response` |
| `OpenId4VcVerifierApi.getVerificationSessionById` | `vein.vp.find_session` |
| `OpenId4VcVerifierApi.findVerificationSessionsByQuery` | `vein.vp.search_sessions` |
| `OpenId4VcVerifierApi.deleteVerificationSessionById` | `vein.vp.delete_session` |
| `OpenId4VcHolderApi.resolveOpenId4VpAuthorizationRequest` | `vein.vp.resolve` |
| `OpenId4VcHolderApi.acceptOpenId4VpAuthorizationRequest` | `vein.vp.accept` |
| `OpenId4VcHolderApi.selectCredentialsForDcqlRequest`, `selectCredentialsForPresentationExchangeRequest` | `vein.vp.Matches.select` |

## OpenID4VCI

| Credo | Oath |
| --- | --- |
| `OpenId4VcIssuerApi.createIssuer` | `vein.vci.create_issuer` |
| `OpenId4VcIssuerApi.getIssuerByIssuerId` | `vein.vci.find_issuer` |
| `OpenId4VcIssuerApi.getAllIssuers` | `marrow.record.search` with `vein.vci.OpenId4VcIssuerRecord` |
| `OpenId4VcIssuerApi.updateIssuerMetadata`, `updateIssuer` | `vein.vci.update_issuer` |
| `OpenId4VcIssuerApi.rotateAccessTokenSigningKey` | `vein.vci.rotate_access_token_key`, and `delete_previous_access_token_keys` |
| `OpenId4VcIssuerApi.createCredentialOffer` | `vein.vci.create_credential_offer` |
| `OpenId4VcIssuerApi.createStatelessCredentialOffer` | `vein.vci.create_stateless_offer` |
| `OpenId4VcIssuerApi.createCredentialResponse`, `createDeferredCredentialResponse` | `vein.vci.answer`, which asks the application's layer of `vein.vci.Issuing` |
| `OpenId4VcIssuerApi.getIssuerMetadata` | `vein.vci.metadata_of` |
| `OpenId4VcIssuerApi.getIssuanceSessionById` | `vein.vci.find_session` |
| `OpenId4VcIssuerApi.deleteIssuanceSessionById` | `vein.vci.delete_session` |
| `OpenId4VcHolderApi.resolveIssuerMetadata` | `vein.vci.resolve_issuer` |
| `OpenId4VcHolderApi.resolveCredentialOffer` | `vein.vci.resolve_offer` |
| `OpenId4VcHolderApi.resolveOpenId4VciAuthorizationRequest` | `vein.vci.start` |
| `OpenId4VcHolderApi.retrieveAuthorizationCodeUsingPresentation` | `vein.vci.finish_presentation` |
| `OpenId4VcHolderApi.parseAuthorizationCodeFromAuthorizationResponse` | `vein.vci.read_authorization_response` |
| `OpenId4VcHolderApi.requestToken` | `vein.vci.request_token` |
| `OpenId4VcHolderApi.refreshToken` | `vein.vci.refresh_token` |
| `OpenId4VcHolderApi.requestCredentials` | `vein.vci.request_credentials` |
| `OpenId4VcHolderApi.requestDeferredCredentials` | `vein.vci.request_deferred` |
| `OpenId4VcHolderApi.sendNotification` | `vein.vci.notify` |
