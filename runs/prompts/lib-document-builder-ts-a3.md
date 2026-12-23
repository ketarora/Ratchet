You are the Typist of Ratchet's night shift. Make ONE small, type-only change to ONE file.

Repository: D:/Download/HACK NIGHTS/HACK NIGHTS/swagger
Edit exactly this file: lib/document-builder.ts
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

Analyst plan: Add explicit type annotations to remove the noImplicitAny errors (L108: TS7053 Element implicitly has an 'any' type because expression of type 'string' can't be used to index type 'ServerObject'.; L165: TS7053 Element implicitly has an 'any' type because expression of type 'string' can't be used to index type 'Omit<OpenAPIObject, "paths"> & GlobalMetadataHost'.; L167: TS7053 Element implicitly has an 'any' type because expression of type 'string' can't be used to index type 'InfoObject'.). Keep runtime behaviour identical, add no new branches, and use no any or suppression comments. Last attempt was rejected: ratchet: lib/document-builder.ts stage errors did not decrease (3 -> 3).

TypeScript errors (verbatim, most relevant first):
- L108: TS7053 Element implicitly has an 'any' type because expression of type 'string' can't be used to index type 'ServerObject'.
- L165: TS7053 Element implicitly has an 'any' type because expression of type 'string' can't be used to index type 'Omit<OpenAPIObject, "paths"> & GlobalMetadataHost'.
- L167: TS7053 Element implicitly has an 'any' type because expression of type 'string' can't be used to index type 'InfoObject'.

Project context from Omega Memory (earlier accepted files and lessons):
- [episodic] lib/decorators/api-response.decorator.ts [NEEDS_HUMAN]: risk signal: Reflect
- [episodic] lib/document-builder.ts [REJECT]: ratchet: lib/document-builder.ts stage errors did not decrease (3 -> 3)
- [episodic] lib/decorators/helpers.ts [NEEDS_HUMAN]: risk signal: Reflect
- [episodic] lib/decorators/api-property.decorator.ts [NEEDS_HUMAN]: risk signal: Reflect

Existing SonarQube issues on this file (keep these clean, do not introduce new ones):
- typescript:S7737 L296: Do not use an object literal as default for parameter `options`.
- typescript:S7737 L238: Do not use an object literal as default for parameter `options`.
- typescript:S7737 L252: Do not use an object literal as default for parameter `options`.
- typescript:S7737 L266: Do not use an object literal as default for parameter `options`.
- typescript:S7737 L281: Do not use an object literal as default for parameter `options`.

Your previous attempt was REJECTED by the Court. Fix these reasons in this attempt:
- ratchet: lib/document-builder.ts stage errors did not decrease (3 -> 3)

Make the smallest edit that removes the errors. Prefer explicit interfaces, type aliases and parameter types over changes to logic.
When done, reply with a short summary of what you changed and why.