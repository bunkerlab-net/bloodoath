# Credo's functions in Bloodoath

One row for each public function of the `*Api.ts` files in Credo 0.7.5, with the function of Bloodoath that does the same. CI
checks that no function is missing, with `demo/assay/peer/src/parity.ts`.
The README of each package lists what it refuses although Credo 0.7.5 accepts it, and why.

Every function takes the tenant where Credo has an agent context. Constructors and `config` are left out, because Bloodoath has
layers and values in their place.

The ledger packages `indy-vdr`, `cheqd` and `hedera` are left out. Below each table is where the demo shows these functions, or
why it does not.

## Records and tenants

| Credo | Bloodoath |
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

Demo: every visitor's wallet is a tenant with its own records. The offices are two more.

## Keys

| Credo | Bloodoath |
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

Demo: each DID, credential and connection makes a key. The page "DIDs" says which ones never leave OpenBao. Importing a
key and encrypting with a shared one are for programs only.

## DIDs

| Credo | Bloodoath |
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

Demo: the page "DIDs" creates `key`, `jwk`, `peer` and `webvh`, changes and ends a `webvh`, and resolves any DID. Importing
a DID needs its private keys, so no page offers it.

## SD-JWT VC and status lists

| Credo | Bloodoath |
| --- | --- |
| `SdJwtVcApi.sign` | `serum.sign` |
| `SdJwtVcApi.present` | `serum.SdJwtVc.present` |
| `SdJwtVcApi.verify` | `serum.verify` |
| `SdJwtVcApi.fetchTypeMetadata` | `serum.SdJwtVc.fetch_type_metadata`, or `serum.fetch_type_metadata` without a credential |
| `SdJwtVcApi.fromCompact` | `serum.SdJwtVc.parse` |
| `SdJwtVcApi.store`, `getById`, `getAll`, `findAllByQuery`, `deleteById`, `update` | `marrow.record` with `serum.SdJwtVcRecord` |
| `TokenStatusListApi.createTokenStatusList` | `serum.create_status_list` |
| `TokenStatusListApi.updateTokenStatusList` | `serum.update_status_list` |
| `TokenStatusListApi.fetchTokenStatusList` | `serum.fetch_status_list` |

Demo: the university degree and the transcript of records. Revoke one at Faber's desk, and check its status in the wallet.

## Mobile documents

| Credo | Bloodoath |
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

Demo: the driving licence, over OpenID4VP. The functions for the Digital Credentials API need a wallet of the operating
system, so the demo does not show them. `packages/capsid` tests them.

## W3C credentials

| Credo | Bloodoath |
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

Demo: the library card (JWT), the course badge (JSON-LD) and the alumni membership (version 2.0 as an SD-JWT). Data
Integrity has no page of its own.

## X.509

| Credo | Bloodoath |
| --- | --- |
| `X509Api.createCertificate` | `clot.Certificate.build` |
| `X509Api.createCertificateSigningRequest` | `clot.CertificateRequest.build` |
| `X509Api.parseCertificateSigningRequest` | `clot.CertificateRequest.from_pem`, `from_der` |
| `X509Api.createCertificateRevocationList` | `clot.Crl.build` |
| `X509Api.validateCertificateChain` | `serum.validate_chain`, or `clot.check_chain` without revocation |
| `X509Api.checkCertificateRevocation` | `serum.standing` |
| `X509Api.fetchCertificateRevocationList` | `serum.fetch_revocation_list` |

Demo: Faber signs the driving licence with a certificate. Requests for certificates and revocation lists are for
authorities, and the demo has none.

## AnonCreds

| Credo | Bloodoath |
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

Demo: the student card. Acme gets a proof that its holder is over 18, without the date of birth. Revoke it at Faber's desk.

## OpenID4VP

| Credo | Bloodoath |
| --- | --- |
| `OpenId4VcApi.issuer`, `verifier`, `holder` | The namespaces `vein.vci` and `vein.vp`. Each role is there without being turned on |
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

Demo: every question at Acme's desk, with DCQL or Presentation Exchange.

## OpenID4VCI

| Credo | Bloodoath |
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

Demo: every offer at Faber's desk by link, also with a transaction code, with approval later, and after a presentation. The
wallet tells Faber when a credential was accepted or removed. Refreshing a token and rotating the key for access tokens
have no page.

## DIDComm

Nothing waits in memory for an answer of the other side, because any replica can get it. Read the event or the record. A
query is a `marrow.record.Query` on the tag with this name.

| Credo | Bloodoath |
| --- | --- |
| `DidCommApi.registerInboundTransport`, `unregisterInboundTransport`, `inboundTransports` | None. The application's server gives its requests to `oath.answer` |
| `DidCommApi.registerOutboundTransport`, `unregisterOutboundTransport`, `outboundTransports` | None. HTTP and WebSocket are built in, and go through `cannula.Cannula` |
| `DidCommApi.registerMessageHandlers` | A layer of `synapse.Handlers` |
| `DidCommApi.registerMessageHandlerMiddleware`, `messageHandlerMiddlewares` | A layer of `synapse.Handlers` that wraps the one around it |
| `DidCommApi.setFallbackMessageHandler`, `fallbackMessageHandler` | The outermost layer of `synapse.Handlers` gets what no protocol knows |
| `DidCommApi.features` | `nerve.Config.features` for those of the application, and `nerve.features` for all |
| `DidCommOutOfBandApi.createInvitation` | `nerve.create_invitation` |
| `DidCommOutOfBandApi.createLegacyInvitation` | `nerve.create_legacy_invitation` |
| `DidCommOutOfBandApi.createLegacyConnectionlessInvitation` | `nerve.create_legacy_connectionless_invitation` |
| `DidCommOutOfBandApi.receiveInvitation` | `nerve.receive_invitation` |
| `DidCommOutOfBandApi.receiveInvitationFromUrl` | `nerve.receive_invitation_from_url` |
| `DidCommOutOfBandApi.receiveImplicitInvitation` | `nerve.receive_implicit_invitation` |
| `DidCommOutOfBandApi.acceptInvitation` | `nerve.accept_invitation` |
| `DidCommOutOfBandApi.parseInvitation` | `nerve.Invitation.from_url`, or `in_url` without a request |
| `DidCommOutOfBandApi.findByReceivedInvitationId` | `nerve.find_by_received_invitation_id` |
| `DidCommOutOfBandApi.findByCreatedInvitationId` | `nerve.find_by_created_invitation_id` |
| `DidCommOutOfBandApi.getAll`, `findAllByQuery` | `nerve.find_out_of_bands` |
| `DidCommOutOfBandApi.getById`, `findById` | `nerve.find_out_of_band` |
| `DidCommOutOfBandApi.deleteById` | `nerve.delete_out_of_band` |
| `DidCommConnectionsApi.acceptOutOfBandInvitation` | `nerve.accept_invitation` |
| `DidCommConnectionsApi.acceptRequest` | `nerve.accept_request` |
| `DidCommConnectionsApi.acceptResponse` | `nerve.accept_response` |
| `DidCommConnectionsApi.returnWhenIsConnected` | The event `ConnectionStateChanged` |
| `DidCommConnectionsApi.sendPing` | `nerve.send_ping` |
| `DidCommConnectionsApi.rotate` | `nerve.rotate` |
| `DidCommConnectionsApi.hangup` | `nerve.hangup` |
| `DidCommConnectionsApi.removePreviousDids` | `nerve.remove_previous_dids` |
| `DidCommConnectionsApi.addConnectionType`, `removeConnectionType` | `nerve.add_connection_type`, `remove_connection_type` |
| `DidCommConnectionsApi.getConnectionTypes` | The member `connectionTypes` of the record |
| `DidCommConnectionsApi.getAll`, `findAllByQuery` | `nerve.find_connections` |
| `DidCommConnectionsApi.findAllByConnectionTypes` | `nerve.find_connections`, query `connectionTypes` |
| `DidCommConnectionsApi.findAllByOutOfBandId` | `nerve.find_connections`, query `outOfBandId` |
| `DidCommConnectionsApi.getByThreadId` | `nerve.find_connections`, query `threadId` |
| `DidCommConnectionsApi.findByDid` | `nerve.find_connections`, query `did` |
| `DidCommConnectionsApi.findByInvitationDid` | `nerve.find_connections`, query `invitationDid` |
| `DidCommConnectionsApi.getById`, `findById` | `synapse.find_connection` |
| `DidCommConnectionsApi.deleteById` | `nerve.delete_connection` |
| `DidCommBasicMessagesApi.sendMessage` | `nerve.send_basic_message` |
| `DidCommBasicMessagesApi.findAllByQuery` | `nerve.find_basic_messages` |
| `DidCommBasicMessagesApi.getById` | `nerve.find_basic_message` |
| `DidCommBasicMessagesApi.getByThreadId` | `nerve.find_basic_messages`, query `threadId` |
| `DidCommBasicMessagesApi.deleteById` | `nerve.delete_basic_message` |
| `DidCommDiscoverFeaturesApi.queryFeatures` | `nerve.query_features`, then the event `DidCommFeatureDisclosureReceived` |
| `DidCommDiscoverFeaturesApi.discloseFeatures` | `nerve.disclose_features` |
| `DidCommDiscoverFeaturesApi.getService` | The parameter `protocol_version` of both |

Demo: the page "Connections", with both versions of DIDComm.

## Credentials and proofs over DIDComm

| Credo | Bloodoath |
| --- | --- |
| `DidCommCredentialsApi.proposeCredential` | `nerve.propose_credential` |
| `DidCommCredentialsApi.offerCredential` | `nerve.offer_credential` |
| `DidCommCredentialsApi.createOffer` | `nerve.create_credential_offer` |
| `DidCommCredentialsApi.acceptProposal`, `negotiateProposal` | `nerve.accept_credential_proposal`, `negotiate_credential_proposal` |
| `DidCommCredentialsApi.acceptOffer`, `negotiateOffer`, `declineOffer` | `nerve.accept_credential_offer`, `negotiate_credential_offer`, `decline_credential_offer` |
| `DidCommCredentialsApi.acceptRequest` | `nerve.accept_credential_request` |
| `DidCommCredentialsApi.acceptCredential` | `nerve.accept_credential` |
| `DidCommCredentialsApi.sendRevocationNotification` | `nerve.send_revocation_notification` |
| `DidCommCredentialsApi.sendProblemReport` | `nerve.send_credential_problem` |
| `DidCommCredentialsApi.getFormatData` | `nerve.credential_format_data` |
| `DidCommCredentialsApi.findProposalMessage`, `findOfferMessage`, `findRequestMessage`, `findCredentialMessage` | `synapse.find_message` with the type of the message and the id of the exchange |
| `DidCommCredentialsApi.getAll`, `findAllByQuery` | `nerve.find_credential_exchanges` |
| `DidCommCredentialsApi.getById`, `findById` | `nerve.find_credential_exchange` |
| `DidCommCredentialsApi.deleteById` | `nerve.delete_credential_exchange` |
| `DidCommCredentialsApi.update` | None. Only the protocol changes an exchange |
| `DidCommProofsApi.proposeProof`, `createProofProposal` | `nerve.propose_proof`, `create_proof_proposal` |
| `DidCommProofsApi.requestProof`, `createRequest` | `nerve.request_proof`, `create_proof_request` |
| `DidCommProofsApi.acceptProposal`, `negotiateProposal` | `nerve.accept_proof_proposal`, `negotiate_proof_proposal` |
| `DidCommProofsApi.acceptRequest`, `negotiateRequest`, `declineRequest` | `nerve.accept_proof_request`, `negotiate_proof_request`, `decline_proof_request` |
| `DidCommProofsApi.acceptPresentation` | `nerve.accept_presentation` |
| `DidCommProofsApi.selectCredentialsForRequest`, `getCredentialsForRequest` | `nerve.ProofCandidates.select`, `nerve.proof_candidates` |
| `DidCommProofsApi.sendProblemReport` | `nerve.send_proof_problem` |
| `DidCommProofsApi.getFormatData` | `nerve.proof_format_data` |
| `DidCommProofsApi.findProposalMessage`, `findRequestMessage`, `findPresentationMessage` | `synapse.find_message` with the type of the message and the id of the exchange |
| `DidCommProofsApi.getAll`, `findAllByQuery` | `nerve.find_proof_exchanges` |
| `DidCommProofsApi.getById`, `findById` | `nerve.find_proof_exchange` |
| `DidCommProofsApi.getByThreadAndConnectionId`, `getByParentThreadAndConnectionId` | `nerve.find_proof_exchanges` with the tags `threadId` or `parentThreadId`, and `connectionId` |
| `DidCommProofsApi.deleteById` | `nerve.delete_proof_exchange` |
| `DidCommProofsApi.update` | None. Only the protocol changes an exchange |

Demo: Faber offers the degree, the transcript and the student card over a connection, and Acme asks for them. The inbox of
the wallet has both. Proposals and other terms than those of the offer have no page.

## Mediation and pickup

| Credo | Bloodoath |
| --- | --- |
| `DidCommMediationRecipientApi.requestMediation` | `nerve.request_mediation` |
| `DidCommMediationRecipientApi.requestAndAwaitGrant` | `nerve.request_mediation`, then the event `DidCommMediationStateChanged` |
| `DidCommMediationRecipientApi.provision` | The same, and then `nerve.set_default_mediator` |
| `DidCommMediationRecipientApi.setDefaultMediator` | `nerve.set_default_mediator` |
| `DidCommMediationRecipientApi.findDefaultMediator`, `discoverMediation` | `nerve.find_default_mediator` |
| `DidCommMediationRecipientApi.findDefaultMediatorConnection` | `nerve.find_default_mediator`, then `synapse.find_connection` |
| `DidCommMediationRecipientApi.findByConnectionId` | `nerve.find_mediation_by_connection` |
| `DidCommMediationRecipientApi.getMediators` | `nerve.find_mediations` |
| `DidCommMediationRecipientApi.getRouting` | `nerve.create_routing` |
| `DidCommMediationRecipientApi.notifyKeylistUpdate` | `nerve.notify_keylist_update` |
| `DidCommMediationRecipientApi.initiateMessagePickup` | `nerve.pick_up_live` in a task, or `pick_up` from time to time |
| `DidCommMediationRecipientApi.stopMessagePickup` | `pick_up_live` ends by itself after `for_ms` |
| `DidCommMediatorApi.grantRequestedMediation` | `nerve.grant_mediation`. Credo has nothing like `deny_mediation` |
| `DidCommMessagePickupApi.pickupMessages` | `nerve.pick_up` |
| `DidCommMessagePickupApi.queueMessage` | `marrow.pickup.add` |
| `DidCommMessagePickupApi.deliverMessages`, `deliverMessagesFromQueue` | `nerve.Socket.collect` |
| `DidCommMessagePickupApi.getLiveModeSession` | `nerve.Socket.is_live`, for the socket that the caller holds |
| `DidCommMessagePickupApi.setLiveDeliveryMode` | `nerve.pick_up_live` |

Demo: "Request mediation" in a connection. The demo's server has an address of its own, so it has nothing to pick up.

## Menus, questions and calls

| Credo | Bloodoath |
| --- | --- |
| `ActionMenuApi.requestMenu` | `nerve.request_menu` |
| `ActionMenuApi.sendMenu` | `nerve.send_menu` |
| `ActionMenuApi.performAction` | `nerve.perform_action` |
| `ActionMenuApi.findActiveMenu` | `nerve.find_active_menu` |
| `ActionMenuApi.clearActiveMenu` | `nerve.clear_active_menu` |
| `QuestionAnswerApi.sendQuestion` | `nerve.send_question` |
| `QuestionAnswerApi.sendAnswer` | `nerve.send_answer` |
| `QuestionAnswerApi.getAll`, `findAllByQuery` | `nerve.find_questions` |
| `QuestionAnswerApi.findById` | `nerve.find_question` |
| `DrpcApi.sendRequest` | `nerve.send_drpc_request`, then the event `DrpcResponseStateChanged` |
| `DrpcApi.recvRequest` | The event `DrpcRequestStateChanged`, then `nerve.send_drpc_response` |

Demo: the talk of a connection with version 1.
