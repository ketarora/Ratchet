You are the Typist of Ratchet's night shift. Make ONE small, type-only change to ONE file.

Repository: D:/Download/HACK NIGHTS/HACK NIGHTS/swagger
Edit exactly this file: lib/plugin/utils/ast-utils.ts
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

Analyst plan: Add explicit type annotations to remove the noImplicitAny errors (L304: TS7034 Variable 'tagResults' implicitly has type 'any[]' in some locations where its type cannot be determined.; L338: TS7005 Variable 'tagResults' implicitly has an 'any[]' type.; L341: TS7010 'getDecoratorArguments', which lacks return-type annotation, implicitly has an 'any[] | NodeArray<Expression>' return type.). Keep runtime behaviour identical, add no new branches, and use no any or suppression comments.

TypeScript errors (verbatim, most relevant first):
- L304: TS7034 Variable 'tagResults' implicitly has type 'any[]' in some locations where its type cannot be determined.
- L338: TS7005 Variable 'tagResults' implicitly has an 'any[]' type.
- L341: TS7010 'getDecoratorArguments', which lacks return-type annotation, implicitly has an 'any[] | NodeArray<Expression>' return type.

Project context from Omega Memory (earlier accepted files and lessons):
- [semantic] lib/plugin/utils/plugin-utils.ts (3->0 errors): export function getDecoratorOrUndefinedByNames( names: string[], decorators: readonly ts.Decorator[], factory: ts.NodeFactory ): ts.Decorat… | export f…
- [semantic] lib/plugin/merge-options.ts (1->0 errors): export interface PluginOptions | export const mergePluginOptions = ( options: Record<string, any> =
- [semantic] lib/utils/reverse-object-keys.util.ts (1->0 errors): export function reverseObjectKeys<T>( originalObject: Record<string, T> ): Record<string, T>
- [semantic] lib/extra/swagger-shim.ts (1->0 errors): export function ApiProperty() | export function ApiPropertyOptional() | export function ApiResponseProperty() | export function ApiBasicAuth() | export functi…

Make the smallest edit that removes the errors. Prefer explicit interfaces, type aliases and parameter types over changes to logic.
When done, reply with a short summary of what you changed and why.