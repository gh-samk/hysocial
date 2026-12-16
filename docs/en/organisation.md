# Organisation data

HySocial stores the details of the organisation (name, address, invoice address, contact person, deputy, payment) under Settings, tab "Organisation". Under [saas-instant](https://github.com/gh-samk/saas-instant) they are the shared record of all apps of your organisation (instance contract 2, guide "Eigene App anbinden" in saas-instant). Without saas-instant everything stays local.

## Settings

- **Who may change it:** only the owner (the one person with access to the admin area). API keys and AI access never reach the organisation data.
- **Required:** name, address, invoice email and the organisation's contact email. Phone, role, deputy, legal form, website, VAT ID and a separate invoice address are optional. The contact address is not the sign-in address; while none is saved, the form suggests the sign-in address.
- **Fresh sign-in:** a new contact address (not the first entry) and a new SEPA mandate ask for the password again, like export and AI keys (limited per session and IP). Without a password (passkey only) the sign-in must be at most 10 minutes old.
- **Notices:** "These details apply to all apps of your organisation" only appears when saas-instant reports other apps. When the instance is connected, a new contact address only takes effect once it is confirmed by email.

## Payment and SEPA mandate

The payment area only appears when saas-instant has supplied creditor data as the operator. Bank transfer is then always possible; direct debit only with the operator's creditor ID and mandate wording. A new IBAN means a new mandate: the server assigns the reference (`HS-…`) when saving, inserts it into the wording and records time and full IP address as evidence. The IBAN is encrypted with `CONFIG_KEY`; afterwards HySocial only shows "ends in 1234". The full IBAN leaves the server only in `GET /api/organisation` to the control plane.

## Interface (instance contract 2)

The manifest says `contract: 2` and `organisationPath: /api/organisation`. The control plane sets three variables when it creates the instance, see [Configuration](configuration.md); without them HySocial runs on its own and the endpoints answer 404.

| Call                    | Behaviour                                                                                                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/organisation` | Record according to `organisation.v1.json`; empty is `null`. 404 without a saved contact address, 401 for a wrong token.                                                                                       |
| `PUT /api/organisation` | Takes over the control plane's merged state (see "Reconciliation"). Requires `If-Match` with the ETag from the `GET`: missing gives 428; a mismatch gives 412 without writing (`*` only counts while no record exists yet). An unchanged state writes nothing and does not raise the revision. 204 with the new `ETag`; 400 for a schema violation, including a full `payment.iban`. The mandate only changes when mask or reference differ. Triggers no change notice. With `X-Contract-Check` the response carries the signature. |

The `GET` returns `ETag: "r<revision>"`, so a save in the app between `GET` and `PUT` is not lost. Both calls need `Authorization: Bearer <ORGANISATION_TOKEN>`; `METRICS_TOKEN` never opens them. Only the `PUT` is exempt from the origin check (CSRF). HySocial has no earlier organisation endpoint with other field names.

**Change notice:** after every local change (not after a `PUT`) HySocial sends a signed `POST` without data to `ORGANISATION_NOTIFY_URL`; the control plane then fetches the state itself. If delivery fails, it is kept in the database and retried after 1 minute, 10 minutes, 1 hour and hourly after that, also after a restart.

## Reconciliation

The control plane merges the states of all apps field by field by timestamp (latest change wins) and writes the result back with `PUT`. HySocial takes it over like this:

- **Missing keys** keep their stored value; only an explicit `null` clears a field. This also applies to `creditor` and `meta.otherApps`.
- **IBAN only on request:** the full IBAN appears only in the response to `GET`, never in the `PUT` and never in a change notice. The `PUT` carries only the masked IBAN (`ibanMasked`) and the mandate evidence. A different mask or mandate reference adopts the other app's mandate without asking again (it was granted there) and drops the local IBAN until it is entered here again. Otherwise the mandate stays as it is.
- **Admin corrections:** account holder and BIC always apply, even without a new mandate. In the app itself neither can be changed without a new IBAN.
- **No write without a change:** an unchanged reconciliation (such as the nightly one) does not raise the revision, so open forms do not fail with 409.

## Setup

The control plane emails you the setup link (`/setup?token=...`). If you open `/setup` without a code, the page shows a field: paste the whole link or just the code at its end; a wrong link leads back to the field. On Coolify the instance runs from `docker-compose.coolify.yml`, with no commands on the server.

If the record already exists when the setup link is opened, setup only shows a notice about it and asks for account and sign-in. The contact address is pre-filled as the sign-in address. Without an existing record setup is unchanged; you enter the organisation details afterwards in Settings.
