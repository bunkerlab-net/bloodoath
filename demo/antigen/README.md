# antigen

The people of the demo: accounts, passkeys, sessions, links and administrators. Passkeys are the only way in. It knows no
HTTP: `heart` reads a request, calls one function, and turns `Refused` into a status and its text.

An antigen is what the body uses to tell its own cells from others.

## Functions

| Function | Does |
| --- | --- |
| `Config.new(public_url)` | The origin and the domain of the passkeys |
| `begin_sign_up`, `finish_sign_up` | A new account with its wallet, and its first session |
| `begin_return`, `finish_sign_up` | Another passkey for whoever has a link to an account |
| `begin_sign_in`, `finish_sign_in` | A session. The passkey says who it is |
| `begin_passkey`, `finish_passkey`, `rename_passkey`, `remove_passkey` | The passkeys of somebody who is signed in |
| `enter`, `sign_out`, `sign_out_elsewhere`, `account.sessions` | Sessions. Call `enter` for each request |
| `Config.cookie`, `no_cookie`, `token_in` | The cookie `oath_session` |
| `Config.is_own_request(origin, content_type)` | Must be true for each request that changes something |
| `leave` | Deletes one's own account |
| `people`, `set_disabled`, `set_role`, `sign_out_person`, `remove_person`, `invite`, `invite_back` | For administrators. Others get `Forbidden` |
| `invite_admin`, `read_link` | The link for the first administrator, and what a link gives |
| `migrate`, `account.sweep` | The tables, and the removal of old rows |
| `work` | Takes the errand `WALLET_ERRAND` and deletes a wallet with its keys |

The `begin_` functions return JSON for `parseCreationOptionsFromJSON` or `parseRequestOptionsFromJSON`, and the `finish_`
functions take what `toJSON` writes.

## Rules

- A challenge lives for 5 minutes and works once, also when the answer is wrong. Any replica can take the answer.
- A session ends after 12 hours, or after 30 minutes without a request. The database has only a hash of its token.
- A link works once, for an hour. Its code is behind the `#`, so browsers send it to no server.
- The last administrator can't be disabled, demoted or deleted, and nobody can remove their last passkey.
- A disabled account loses its sessions at once. Only the holder of its passkey learns why.

## Known weaknesses

- Anybody can see whether a username is taken, because they can try to sign up with it.
- Nothing limits how often somebody asks for a challenge. Each one is a row for 5 minutes.
- If OpenBao is gone for more than about 13 minutes, a wallet's keys stay. `marrow.outbox.count_lost` counts such errands.

## Tests

`blood test demo/antigen`, and `GITHUB_ACTIONS=1 scripts/test-marrow.sh demo/antigen` for PostgreSQL. `forge_tests.blood` is a
browser with a passkey in software.
