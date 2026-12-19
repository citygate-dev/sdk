# Citygate Traveler Document 1.0

One JSON document describes one account. Citygate stores exactly this, plus the keys and provider ids that sign-in needs. The owner can read it at any time at `GET /api/me/document`.

```json
{
  "citygate": "1.0",
  "handle": "mira",
  "name": "Mira K",
  "email": "mira@example.org",
  "avatar": {"v": "1.0", "body": {"plan": "biped", "surface": "#C68642"}},
  "inventory": [{"id": "zopf", "origin": "adliswil", "name": "Zopf", "qty": 2, "kind": "food", "attested": true, "at": "2026-12-17T09:30:00.000Z"}],
  "worlds": [{"world": "adliswil", "first": "2026-12-17T09:12:00.000Z"}],
  "identities": [{"provider": "google", "linked": "2026-12-17T09:10:00.000Z"}],
  "passkeys": 1,
  "created": "2026-12-17T09:10:00.000Z",
  "updated": "2026-12-17T09:30:00.000Z"
}
```

| Field | Meaning |
|---|---|
| `citygate` | Version of this document format. |
| `handle` | The unique name. 3 to 24 characters of `a-z`, `0-9` and underscore. No two accounts share one. The owner can change it while the new one is free. |
| `name` | The display name, up to 32 characters. Not unique. |
| `email` | A verified address, or null. It comes from an email code or from a sign-in provider that states it checked the address. One address belongs to one account. Worlds never receive it. |
| `lang` | The language the traveler wants worlds in: an ISO 639-1 code (`pl`), optionally with a region (`de-CH`), or null. Optional: documents written before it existed leave it out. |
| `avatar` | An Avatar 1.0 document, or null. |
| `inventory` | Up to 128 item stacks, see Item 1.0. |
| `worlds` | The worlds the traveler entered while signed in, with the first time. |
| `identities` | The sign-ins linked to the account, by provider name. |
| `passkeys` | How many passkeys are registered. |
| `created`, `updated` | ISO 8601 timestamps. |

## Sign-ins lead to one account

A sign-in that Citygate has seen before opens its account. A new one joins the account that is signed in at that moment, or else the account that already holds the same verified email address. Only when neither exists does it start a new account. So signing in with Google today and GitHub next month leads to the same handle, avatar and inventory, as long as both report the same verified address.

## What a world sees

A world never gets this document. It gets a pass with a pairwise `sub`, the handle, the display name, the language, the avatar and up to 32 item stacks. With its world key it can read the same fields and the whole inventory for a `sub` it was given.

## Durability

An account has no expiry. Nothing in Citygate deletes one except the owner's own delete request. The database keeps continuous backups and is locked against deletion, see docs/operations.md.
