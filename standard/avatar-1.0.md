# Eidoweave 1.0 • Portable avatar intent

**Independent open specification | Edition 1.0.0 | Wire version 1.0**

This document defines a small appearance vocabulary, a destination capability vocabulary and an exact operation on the two. Its interoperability unit is a **request for traits**. Two compliant renderers can look very different. The invariant is that the same source and same capability profile yield the same requested values, adaptations and blocking decision, while the source remains recoverable.

Sections 1–8 are normative. Examples and rationale are informative. The capitalized terms MUST, MUST NOT, SHOULD, SHOULD NOT and MAY carry the meanings of [BCP 14](https://www.rfc-editor.org/info/bcp14/) (RFC 2119 and RFC 8174) only when capitalized. This text governs in case of a discrepancy with the [schemas](./), code or examples. Such a discrepancy is a release defect.

## 1. Roles and boundaries

A **source** is a user-controlled byte sequence that describes one fictional or virtual character. A **profile** is a complete declaration of traits available for one projection context. A **view** contains the result in destination vocabulary. A **projection** is a view together with an ordered change report and an automatic-application veto. An **anchor** selects a present trait that the author requires to be unchanged for automatic application.

A conformance claim MUST name the wire version, role(s), implementation version and tested capability profiles where applicable. A role MUST implement every requirement applicable to it, including the private-data rules when handling user content.

| Role | Required behavior |
|---|---|
| Writer | Emit valid sources only, including after intentional edits. Distinguish omission from explicit values. |
| Reader | Validate the entire source before use. Reject violations, including in ignored content. |
| Profile provider | Publish a valid, ordered profile for the selected context. Reevaluate it when allowed assets, rig, permissions or policy change. |
| Projector | Implement Reader and profile validation. Compute `project` exactly as in section 5 without input mutation. |
| Relay | Implement Reader. On authorized forwarding return the original validated source octets unchanged. |
| Renderer | Consume a valid projection from a trusted projector or recompute it from validated inputs. Observe the veto and actual realization requirements in section 6. |

A product MAY implement a subset of roles. Projection tests exercise data processing. They cannot certify artistic resemblance, item ownership, physical function, accessibility or consent.

## 2. Wire envelope and validation order

Source and profile are separate [RFC 8259](https://www.rfc-editor.org/rfc/rfc8259.html) JSON texts. Implementations MUST enforce the following rules before treating data as trusted. Use `application/json` and external role information when a media type is needed. No filename, compression, transport, account, unique identifier, canonical serialization or signature is defined.

1. Measure the uncompressed bytes of each document separately. More than 32,768 bytes MUST fail with `E_SIZE`, even when also malformed. Read at most the limit plus one byte to decide oversize. Empty input is invalid. Callers MUST bound decompression, time and concurrent requests separately or refuse compressed input.
2. Require strict UTF-8 without a leading BOM. Require exactly one object with only JSON whitespace (space, tab, LF, CR) around it. Reject invalid encodings, comments, trailing data and non-JSON constructs. Validate string escapes and pair UTF-16 surrogates before comparing decoded values. Lone surrogates are invalid. No normalization, case folding or replacement decoding.
3. Container depth MUST be at most 8, counting the root as 1 and every nested object or array as one more. Each object has at most 64 members, each array at most 64 items. Apply these bounds while parsing, before descending past the limit. Each decoded string including each key is at most 256 UTF-8 bytes and contains no U+0000–001F or U+007F–009F. Unicode noncharacters are not separately excluded. Every object MUST have unique decoded keys, including keys spelled using escapes. The exact keys `__proto__`, `prototype` and `constructor` are forbidden at every depth.
4. Numbers MUST use the entire ASCII token `-?(0|[1-9][0-9]*)`, exclude `-0` and lie in [−2147483647, 2147483647]. No fractions, exponent notation or coercion, including boolean-to-number coercion.
5. Apply the corresponding closed content model in sections 3 or 4. Unless specified, arrays have no duplicates and objects reject undeclared fields. For all invalid input within the size limit, fail with `E_INVALID` and produce no partial result. A local read failure MAY be distinguished as `E_IO`. For a pair, check source first. Readers MUST NOT echo rejected content into diagnostics by default.

An implementation MAY fuse these checks if the observable result is identical. Ordinary last-key-wins JSON decoding followed by schema validation is insufficient. The standalone [avatar](avatar.schema.json), [profile](avatar-profile.schema.json) and [projection](avatar-projection.schema.json) schemas use [JSON Schema Draft 2020-12](https://json-schema.org/draft/2020-12). They describe structural constraints after decoding. Byte count, token spelling, depth and the projection algorithm remain separate requirements.

## 3. Source

The smallest source is `{"v":"1.0","body":{"plan":"biped"}}`. Required members are `v` (exact string `"1.0"`) and `body`. Optional members are `wear`, `support`, `anchors` and `extensions`. Omission means no preference. A renderer MAY supply local defaults for omitted traits. A projector MUST never add them. JSON null is allowed only inside extension payloads.

### 3.1 Body

Only `plan` is required. A plan describes the primary silhouette and locomotor layout of a neutral model. It neither predicts ability nor prescribes the number of bones. Every combination of valid fields is legal.

| Field | Type or values | Meaning |
|---|---|---|
| plan | `biped`, `quadruped`, `float` | Upright paired-leg layout, horizontal four-limb layout, or suspended body without required ground contact |
| height | integer 200–5000 | Vertical body extent in millimetres in a neutral extended pose |
| breadth | integer 50–1500 | Maximum left-right width of the trunk divided by height, in thousandths |
| head | integer 50–700 | Vertical extent of the primary head divided by height, in thousandths |
| surface | color | Dominant exposed body swatch, including skin, shell or fur |
| pattern | `plain`, `stripe`, `spot`, `band` | No contrasting marks, repeated elongated marks, isolated patches, or one continuous transverse mark |
| accent | color | Contrasting body marking swatch |
| crest | `none`, `short`, `coil`, `sweep`, `spike` | Absent, close contour, rounded curls, directional flowing mass, or pointed tufts on the head |
| crestColor | color | Hair, quill or analogous crest swatch |
| eyes | color | Iris or analogous primary visual sensor swatch |
| tail, wings | boolean each | Presence of a trailing appendage or wing structures respectively. False explicitly requests absence. |

Measure height along local up from lowest to highest point of the neutral base body, excluding crest, tail, wings, gear, supports, floating clearance and effects. Include the primary head and weight-bearing limbs. For a seated design use the neutral underlying model extent, even if only a seated pose is shown. Use the trunk and primary head before hair, limbs, clothing and equipment. If a feature lacks a meaningful reference, a writer SHOULD omit that measurement. Ratios are dimensionless even if height is omitted. For example, height 1600 and head 250 imply a 400 mm head before stylization. Writers quantizing measurements SHOULD choose the nearest in-range integer with ties down and disclose clipping.

A color is exactly `#` and six uppercase hexadecimal digits in R, G, B order. Each pair is one nonlinear 8-bit [sRGB](https://www.w3.org/TR/css-color-4/#hex-notation) component with no alpha. Colors express unlit appearance intent, independent of lighting or material. Swatches survive even when the corresponding motif is absent. They MUST NOT force the appearance of a motif.

### 3.2 Wear and support

If present, `wear` is a nonempty object. Each optional slot holds exactly `{"kind":STRING,"color":COLOR}`. Color is the dominant material swatch. Slot semantics are independent of shape, brand and asset ID.

| Slot | Kinds in vocabulary order | Semantic distinction |
|---|---|---|
| torso | `shirt`, `coat`, `robe`, `armor` | Fitted top, outer jacket, draped long garment, structured protective appearance |
| head | `cap`, `hood`, `crown` | Low head covering, surrounding cloth, raised circlet |
| face | `glasses`, `visor`, `mask` | Paired lenses, broad eye shield, face covering |
| back | `pack`, `cape` | Carried container, trailing garment |

`support` is a separate optional string. `chair` denotes a wheelchair, `cane` a single hand-held walking aid and `frame` a walking frame. Their meaning is independent of body plan. They MUST NOT be substituted for one another. A visual representation makes no claim of sufficient mobility functionality. Hosts MUST preserve accessible navigation and input services independently of avatar appearance.

### 3.3 Anchors and extensions

`anchors`, if present, is a nonempty array of distinct strings drawn from paths present in this source. Paths are `body.` plus a single body key, `wear.` plus a single slot, or `support`. A wearable is atomic, including its color. Order has no effect. A path selects the exact value, with no tolerance. Changes to any selected value veto automatic application. A path cannot refer to a default, an extension, a version or another anchor.

`extensions`, if present, is a map of 1–8 entries. Each key MUST match the whole ASCII expression `[a-z][a-z0-9]{0,15}(\.[a-z][a-z0-9]{0,15}){2,4}`. Use a reversed domain controlled by the designer followed by a short name with a version suffix when needed. The reserved example namespace `org.example` is for illustration. A name implies no authority and MUST NOT be resolved. Each payload is a nonempty object of arbitrary JSON values subject to section 2, with repeated array values allowed.

Every 1.0 base projector treats **all** extensions as opaque, including recognized names. Negotiated additional behavior MAY run separately with consent. It MUST preserve the base result, avoid weakening anchors and report its own adaptations. A feature requiring mandatory understanding requires a new negotiated contract. A writer modifying a source MUST preserve untouched extension values recursively or ask before creating a separate, explicitly reduced source. Object order and escape spelling are immaterial for editing. Relay fidelity is byte-exact.

## 4. Destination profile

All fields in this table are required. A profile is local policy data, independent of the transported source. Select it before projection. A public profile MUST NOT imply a right to use any particular asset.

| Field | Contract |
|---|---|
| v | Exact string `"1.0"` |
| plans | Nonempty array of supported plan values |
| steps | Closed object with `height`, `breadth`, `head`. Each is an integer from 1 to 1000 in that field's units |
| palette | Array of 0–32 colors. Empty means unrestricted sRGB8 |
| patterns, crests | Arrays of supported pattern and crest values respectively |
| tail, wings | Booleans stating whether presence can be requested. Absence is always representable |
| wear | Closed object with all four slot names, each an array of available kinds for that slot |
| supports | Array of available support values |

All arrays have distinct members. Except for plans and palette, an empty array means no available value. When a fallback is called for, the first listed value wins. Vocabulary order in this document is not a ranking. Profiles have no unsupported state for dimensions or swatches. A fixed rig or missing material channel that cannot realize them requires the additional disclosure and veto in section 6. The profile MUST reflect the available combination. If only a particular plan can wear a cape, select or derive a plan-specific profile before projecting. A host MUST disclose later incompatibilities as realization losses.

## 5. Projection algorithm

Validate both inputs. Never mutate either. Build a new object `{"view":{"v":"1.0","body":{}},"changes":[],"blocked":false}` and apply the following steps. Object order is immaterial. Paths and comparisons are case sensitive, without locale processing.

For each present body field and each present slot and support, copy the exact requested value to the corresponding path unless a rule below replaces or omits it. Record **exactly one** change per changed or omitted path. Do not report unchanged values.

| Input | Rule | Reason when changed |
|---|---|---|
| plan, pattern, crest | Keep if listed in the corresponding array. Otherwise use its first entry. If empty, omit | `fallback` or `omit` |
| height, breadth, head | Select the nearest allowed value as defined below | `step` |
| surface, accent, eyes, crestColor | Apply palette function below | `palette` |
| tail, wings | Omit true when capability is false. Preserve explicit false | `omit` |
| support | Keep only if listed. Never fall back | `omit` |
| wear slot | Empty destination list omits the entire slot. Otherwise keep a listed kind or select the first. Apply palette to its color | `omit`, `fallback`, `palette`, or `fallback+palette` for both changes |

For a dimension in inclusive source range [L,H] and step S, candidates are **L, H and every integer multiple of S in that range**, aligned at zero. Minimize absolute distance from the source, breaking ties toward the smaller candidate. Example with head step 1000 and input 375, only 50 and 700 are legal, so choose 50.

For a nonempty palette minimize `(R-r)² + (G-g)² + (B-b)²` in encoded integer RGB8. Equal distances choose the earliest entry. With an empty palette keep the original. This bounded integer rule gives identical decisions across SDKs. It does not model perceptual similarity, lighting or display gamut.

Omit `wear` if no slots survive. Never include `anchors` or `extensions` in the view. For **each** extension add a change with path `extensions.` followed by the entire map key and reason `opaque`. No extension payload appears in a projection.

A change has exactly `path`, `reason` and `anchored`. The last is a boolean equal to membership of the path in the source anchors, false for any extension. Sort the array by ascending ASCII path bytes including dots, shorter prefix first. Set `blocked` true if and only if some change is anchored. Return all three fields, even on a veto. A blocked result is a successful calculation and MAY be inspected locally. The result MUST be deterministic by JSON value. The view alone is structurally valid as a new minimal-intent document. It is never a substitute for the source in relay.

**Worked case.** [Tide](../examples/tide.json) requests a quadruped and anchors the plan and tail. [Orbit](../profiles/orbit.json) only offers float. The plan changes to float with `fallback` and `anchored:true`, the tail survives and the result is blocked. [Atelier](../profiles/atelier.json) projected from the original yields no changes. Applying it to the Orbit view cannot restore the quadruped. See [all results](../conformance/projection.json).

## 6. Realization, consent and return

1. Before applying an appearance, the host MUST show or make available an accessible explanation of requested and projected traits, losses and anchors. A blocked preview MUST NOT be silently equipped, committed, exported as accepted or used as a new source. Explicit approval of the specific degraded appearance permits that local appearance only. It does not remove the veto in the report or authorize later transfers. Users MUST be able to decline or choose a different profile.
2. Apply the plan to the neutral local rig, then body ratios, markings, crest and appendages, then clothing and support. This is a dependency order, not a drawing order. A renderer MAY use stylized shapes or a different scale. It SHOULD preserve relative proportions where possible, keep visible distinctions between motifs and preserve colors as material inputs. The destination decides assets, topology, animation, shaders and collision. Do not infer permissions, demographics, abilities or gameplay parameters.
3. If fitting, accessibility, moderation, unavailable assets, rig limits or occlusion defeat a projected request, the renderer MUST expose the additional affected paths and explanation separately from the base report. On additional loss of an anchored trait it MUST also veto automatic application. Never quietly remove a support to resolve a conflict. Prefer an alternate placement or compatible asset and otherwise ask the user. Preview-only illustrations MUST identify their scope and limitations. They cannot certify renderer fidelity.
4. Preserve the validated source separately from local edits for the duration authorized. On every hop recompute from the original and the new profile. On return, reuse the preserved source, including any opaque payloads and anchors. The relay MUST NOT substitute a normalized serialization. If original bytes are unavailable, report that loss and do not claim a round trip. Bitwise restoration of a source does not recover past assets, policies, engine state or screenshots.
5. To promote user edits, show a source-level diff, revalidate all paths and payload limits and create a distinct source on explicit confirmation. If removing a trait would invalidate an anchor, require explicit anchor revision. Never merge local substitutions as authored preferences. No automatic reverse mapping is defined.

## 7. Data protection and trust

This is untrusted, potentially identifying appearance data. It is neither an identity credential nor evidence of age, consent, asset rights, payment, inventory, authorship or provenance. It conveys no code or remote resource loading authority. Implementations MUST NOT execute, resolve, fetch or interpret any value as a command, filesystem path, URL or script. Treat opaque values as untrusted even after validation. Use safe text sinks, isolate bidirectional text and avoid displaying hidden content automatically.

Hosts MUST disclose recipient, purpose, retention and extension handling before transfer, require affirmative permission for that transfer and support cancellation before sending. Provide a way to inspect, minimize, discard and revoke future sharing. Declining opaque data transfer requires either no relay or a separately approved reduced source. Never promise remote recall. Use authenticated, confidential transport and enforce permissions independently when a host offers network transfer. Do not retain raw documents or stable fingerprints in ordinary logs. See the [threat model](../SECURITY.md).

## 8. Versioning and conformance evidence

A 1.0 reader MUST reject any other `v` string, any unknown core member and any out-of-vocabulary value. An unknown conforming extension is valid. Implementations supporting multiple versions MUST dispatch explicitly, without guessing a nearest version. Negotiate a common version out of band. If there is none, decline or obtain explicit permission to create a new, separately validated source with migration losses shown.

Patch editions clarify wording and repair implementation or vector defects without changing normative valid inputs or results. A new wire minor may add vocabulary or optional members with explicit opt-in. Existing unchanged valid inputs MUST keep their meaning and projection under a minor upgrade apart from version literals. Semantic reinterpretation, altered fallbacks, new required fields or changed limits require a new major. See [governance](../GOVERNANCE.md).

Implementers SHOULD run the [conformance kit](../conformance/README.md) and disclose roles, version, toolchains, skipped cases, deviations and date. A conformance statement MUST include known limitations. No central certification, registration, endpoint or reserved file suffix is required.
