# Citygate Item Standard 1.0

An item stack is a small JSON object that names something a traveler carries. It is deliberately not a 3D asset. A world draws a stack with its own art, the way it draws an avatar from traits.

## 1. The stack

```json
{"id": "zopf", "origin": "adliswil", "name": "Zopf", "qty": 2, "kind": "food", "note": "Still warm", "attested": true}
```

| Field | Required | Rule |
|---|---|---|
| `id` | yes | Names the item inside its origin world. `a-z`, `0-9`, dot, dash and underscore, starting with a letter or digit, at most 64 characters. |
| `origin` | yes | Id of the world the item comes from. Citygate fills it in. |
| `name` | yes | What a traveler reads. 1 to 64 characters, no control characters, no `<` or `>`. |
| `qty` | no | Whole number from 1 to 9999. Missing means 1. |
| `kind` | no | One of `food`, `drink`, `tool`, `wear`, `material`, `book`, `token`, `other`. Missing means `other`. |
| `note` | no | Up to 140 characters of extra text. |
| `attested` | set by Citygate | `true` when the origin world wrote the stack with its world key. `false` when a browser declared it. |

A stack is identified by `origin` and `id` together. Two worlds may both have an `apple` and they stay separate stacks.

## 2. Where stacks live

A signed-in traveler's stacks are kept in their Citygate account, at most 128 of them, and never expire. A pass carries up to 32: attested stacks first, then the newest. A guest has no account, so their stacks travel in the pass only and are gone when they close the tab.

## 3. What a world MUST do

1. **Accept every valid stack.** A world MUST NOT fail, drop the traveler or hide the inventory because a stack has an origin or id it does not know.
2. **Have a look for every kind.** A world MUST be able to show a stack of each of the eight kinds with a generic icon or model and its `name`. A stack whose origin and id the world recognises MAY get its exact model.
3. **Show the name as text.** Never as HTML.
4. **Decide what works.** A world chooses whether a foreign stack has any effect. Showing it is required, honouring it is not.
5. **Trust by `attested`.** An unattested stack is a claim. Do not give anything of value for it. An attested stack was written by its origin world and Citygate vouches for that, after the pass signature has been verified.
6. **Send what the traveler carries.** On leaving, pass the traveler's stacks from this world to `Citygate.leave({items})`. For items of this world the list is the whole truth: a stack that is no longer listed is removed from the account, unless it is attested.

## 4. Giving and taking back

A world that wants its items to count elsewhere writes them with its world key. `<sub>` is the `sub` claim of the traveler's pass.

```
GET    /api/travelers/<sub>                 handle, name, avatar and the whole inventory
POST   /api/travelers/<sub>/items           {id, name, qty, kind, note}   adds qty to the stack, marks it attested
DELETE /api/travelers/<sub>/items/<id>?qty=1   takes back qty, or the whole stack without qty
```

All three need the header `X-Citygate-Key`. A world can only write stacks whose origin is itself. The MCP tools `get_traveler`, `grant_item` and `take_item` do the same.
