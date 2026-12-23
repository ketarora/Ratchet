You are the Typist of Ratchet's night shift. Make ONE small, type-only change to ONE file.

Repository: D:/Download/HACK NIGHTS/HACK NIGHTS/swagger
Edit exactly this file: lib/type-helpers/omit-type.helper.ts
Do not edit, create or delete any other file.
Do not run git commands, do not commit, do not push, do not change tsconfig, package.json or CI files.

Goal: remove the TypeScript noImplicitAny errors listed below by adding explicit, correct type annotations.
Keep runtime behaviour identical: annotations are erased when TypeScript compiles, so the emitted JavaScript must stay the same.
Add no new branches or runtime checks. Do not add new dependencies.

Forbidden in your change (the Court rejects all of these):
- the word `any` in any type position (`: any`, `as any`, `any[]`, `Array<any>`, `Record<..., any>`)
- `as unknown as` casts
- @ts-ignore, @ts-expect-error, @ts-nocheck, eslint-disable, biome-ignore, NOSONAR, noinspection
- skipping, deleting or weakening tests or assertions

Analyst plan: Add explicit type annotations to remove the noImplicitAny errors (L70: TS7053 Element implicitly has an 'any' type because expression of type '"_OPENAPI_METADATA_FACTORY"' can't be used to index type 'typeof OmitTypeClass'.; L71: TS7053 Element implicitly has an 'any' type because expression of type '"_OPENAPI_METADATA_FACTORY"' can't be used to index type 'typeof OmitTypeClass'.). Keep runtime behaviour identical, add no new branches, and use no any or suppression comments. Last attempt was rejected: ratchet: lib/type-helpers/omit-type.helper.ts stage errors did not decrease (2 -> 2).

TypeScript errors (verbatim, most relevant first):
- L70: TS7053 Element implicitly has an 'any' type because expression of type '"_OPENAPI_METADATA_FACTORY"' can't be used to index type 'typeof OmitTypeClass'.
- L71: TS7053 Element implicitly has an 'any' type because expression of type '"_OPENAPI_METADATA_FACTORY"' can't be used to index type 'typeof OmitTypeClass'.

Project context from Omega Memory (earlier accepted files and lessons):
- [episodic] lib/services/model-properties-accessor.ts [NEEDS_HUMAN]: risk signal: Reflect
- [episodic] lib/type-helpers/mapped-types.utils.ts [NEEDS_HUMAN]: risk signal: Reflect, Object.defineProperty
- [episodic] lib/type-helpers/omit-type.helper.ts [REJECT]: ratchet: lib/type-helpers/omit-type.helper.ts stage errors did not decrease (2 -> 2)
- [episodic] lib/plugin/visitors/model-class.visitor.ts [REJECT]: ratchet: lib/plugin/visitors/model-class.visitor.ts stage errors did not decrease (17 -> 17)

Your previous attempt was REJECTED by the Court. Fix these reasons in this attempt:
- ratchet: lib/type-helpers/omit-type.helper.ts stage errors did not decrease (2 -> 2)

Make the smallest edit that removes the errors. Prefer explicit interfaces, type aliases and parameter types over changes to logic.
When done, reply with a short summary of what you changed and why.