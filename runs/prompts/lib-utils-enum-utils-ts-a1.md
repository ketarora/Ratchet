You are the Typist of Ratchet's night shift. Make ONE small, type-only change to ONE file.

Repository: D:/Download/HACK NIGHTS/HACK NIGHTS/swagger
Edit exactly this file: lib/utils/enum.utils.ts
Do not edit, create or delete any other file.
Do not run git commands, do not commit, do not push, do not change tsconfig, package.json or CI files.

Goal: remove the TypeScript noImplicitAny errors listed below by adding explicit, correct type annotations.
Keep runtime behaviour identical: annotations are erased when TypeScript compiles, so the emitted JavaScript must stay the same.
Add no new branches or runtime checks. Do not add new dependencies.
Work fast: read only the target file and at most one imported type file if you must. Do not run npm test, tsc, builds, installs, or git. Do not explore the rest of the repository. Apply one small edit and finish.
If the errors cannot be fixed by type-only annotations, make no change and reply with the reason.

Forbidden in your change (the Court rejects all of these):
- the word `any` in any type position (`: any`, `as any`, `any[]`, `Array<any>`, `Record<..., any>`)
- `as unknown as` casts
- @ts-ignore, @ts-expect-error, @ts-nocheck, eslint-disable, biome-ignore, NOSONAR, noinspection
- skipping, deleting or weakening tests or assertions

Analyst plan: Add explicit type annotations to remove the noImplicitAny errors (L37: TS7015 Element implicitly has an 'any' type because index expression is not of type 'number'.; L155: TS7053 Element implicitly has an 'any' type because expression of type '"enum"' can't be used to index type 'SchemaObject | ReferenceObject'.). Keep runtime behaviour identical, add no new branches, and use no any or suppression comments.

TypeScript errors (verbatim, most relevant first):
- L37: TS7015 Element implicitly has an 'any' type because index expression is not of type 'number'.
- L155: TS7053 Element implicitly has an 'any' type because expression of type '"enum"' can't be used to index type 'SchemaObject | ReferenceObject'.

Project context from Omega Memory (earlier accepted files and lessons):
- [semantic] lib/plugin/utils/plugin-utils.ts (3->0 errors): export function getDecoratorOrUndefinedByNames( names: string[], decorators: readonly ts.Decorator[], factory: ts.NodeFactory ): ts.Decorat… | export f…
- [semantic] lib/utils/reverse-object-keys.util.ts (1->0 errors): export function reverseObjectKeys<T>( originalObject: Record<string, T> ): Record<string, T>
- [semantic] lib/plugin/utils/ast-utils.ts (3->0 errors): export function renderDocNode(docNode: DocNode) | export function isArray(type: Type) | export function isTuple(type: Type) | export function getTypeArgum…
- [semantic] lib/extra/swagger-shim.ts (1->0 errors): export function ApiProperty() | export function ApiPropertyOptional() | export function ApiResponseProperty() | export function ApiBasicAuth() | export functi…

Make the smallest edit that removes the errors. Prefer explicit interfaces, type aliases and parameter types over changes to logic.
When done, reply with a short summary of what you changed and why.