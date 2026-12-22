# @mysten/codegen

## 0.12.32

## 0.12.31

### Patch Changes

- Updated dependencies [8d888b1]
- Updated dependencies [cb88e7e]
- Updated dependencies [1e1cb5a]
  - @mysten/sui@3.2.0

## 0.12.30

## 0.12.29

## 0.12.28

### Patch Changes

- Updated dependencies [6522e9c]
  - @mysten/sui@3.1.0

## 0.12.27

## 0.12.26

## 0.12.25

### Patch Changes

- Updated dependencies [233b207]
- Updated dependencies [98cb619]
- Updated dependencies [e39d2a9]
- Updated dependencies [d4e4406]
- Updated dependencies [693482d]
- Updated dependencies [233b207]
- Updated dependencies [1bf4878]
- Updated dependencies [1871849]
- Updated dependencies [19d3a1c]
- Updated dependencies [52660ab]
- Updated dependencies [f43f64d]
- Updated dependencies [659c915]
- Updated dependencies [2cb1611]
- Updated dependencies [faf8d74]
  - @mysten/sui@3.0.0

## 0.12.24

## 0.12.23

### Patch Changes

- Updated dependencies [401d6d1]
  - @mysten/sui@2.39.0

## 0.12.22

### Patch Changes

- Updated dependencies [7b88b72]
  - @mysten/sui@2.38.0

## 0.12.21

### Patch Changes

- de91ff2: Upgrade toml to require version 5.0.1 or later, fixing reported security vulnerabilities.

## 0.12.20

### Patch Changes

- Updated dependencies [3aa65e2]
- Updated dependencies [785655d]
  - @mysten/sui@2.37.0

## 0.12.19

### Patch Changes

- Updated dependencies [ad42dd8]
- Updated dependencies [7a9b3e5]
  - @mysten/sui@2.36.0

## 0.12.18

### Patch Changes

- Updated dependencies [55b1d3f]
  - @mysten/sui@2.35.0

## 0.12.17

### Patch Changes

- Updated dependencies [953e584]
  - @mysten/sui@2.34.0

## 0.12.16

## 0.12.15

## 0.12.14

### Patch Changes

- Updated dependencies [2e9856f]
  - @mysten/sui@2.33.0

## 0.12.13

### Patch Changes

- Updated dependencies [4394023]
  - @mysten/sui@2.32.0

## 0.12.12

## 0.12.11

## 0.12.10

## 0.12.9

### Patch Changes

- Updated dependencies [15eb25e]
- Updated dependencies [15eb25e]
  - @mysten/sui@2.31.0

## 0.12.8

### Patch Changes

- Updated dependencies [cc2aec1]
  - @mysten/sui@2.30.0

## 0.12.7

### Patch Changes

- Updated dependencies [ee96ca4]
  - @mysten/sui@2.29.0

## 0.12.6

### Patch Changes

- Updated dependencies [5c16cf4]
  - @mysten/sui@2.28.0

## 0.12.5

## 0.12.4

### Patch Changes

- Updated dependencies [7c696dc]
  - @mysten/sui@2.27.0

## 0.12.3

### Patch Changes

- f2f7048: Upgrade workspace dependencies, remove the legacy dapp-kit package, and migrate the
  remaining consumers to the current gRPC-based dapp-kit. Remove the legacy API reference while
  retaining the migration guide and deprecation notice.

## 0.12.2

## 0.12.1

### Patch Changes

- Updated dependencies [87989d5]
  - @mysten/sui@2.26.0

## 0.12.0

### Minor Changes

- 19e85a3: Add a `bcsOverrides` package option that replaces generated BCS types with custom ones
  (for example, types with `transform`s). Each entry names the Move `type` it replaces and the
  `source` module the replacement is imported from, optionally narrowed to specific `fields`. A
  datatype for which codegen emits a declaration has that declaration replaced, so every use picks
  it up; everything else is substituted wherever the type is rendered, at any depth (an override on
  `u64` also replaces the `u64` inside `vector<u64>` and `Option<u64>`). `fields` is a glob matched
  against `module::Type.field` (or `module::Type.variant.field`) where `*` matches any run of
  characters, and a glob that names no module applies in every module. Entries are tried in
  declaration order and the first match wins. Replacement sources are imported from paths resolved
  relative to the config file (or bare package specifiers), with an optional `#ExportName` fragment.
- 19e85a3: Add a per-package `configArguments` codegen option for mapping function parameters and
  package addresses to a runtime config object. Matchers reference types as `module::Type` for the
  package's own types, `@pkg/name::module::Type` for dependency packages from the codegen config, or
  by explicit address, and support type matchers, per-function matchers
  (`{ function, parameterName | parameterIndex }`), and multi-matcher keys. Matched parameters
  become optional in generated `arguments` and resolve from a typed optional `config` object; keys
  binding multiple distinct types (or generics) are typed as resolver functions receiving the
  parameter's instantiation and call-site metadata. Each package emits a `config-arguments.ts`
  convenience interface. Also treat `0x2::accumulator::AccumulatorRoot` as a well-known object that
  is auto-injected like `Clock`.
- a217536: Resolve MVR package names, preserve named package and type identifiers in generated code,
  support separate source package IDs, and add configurable fullnode URLs for on-chain package
  summaries.

### Patch Changes

- Updated dependencies [f76883d]
- Updated dependencies [f76883d]
- Updated dependencies [f76883d]
- Updated dependencies [f76883d]
- Updated dependencies [f76883d]
  - @mysten/sui@2.25.0

## 0.11.14

### Patch Changes

- Updated dependencies [c5f452f]
  - @mysten/sui@2.24.0

## 0.11.13

## 0.11.12

## 0.11.11

### Patch Changes

- Updated dependencies [f9bfbbf]
- Updated dependencies [f9bfbbf]
  - @mysten/sui@2.23.0

## 0.11.10

## 0.11.9

## 0.11.8

### Patch Changes

- Updated dependencies [899d9e3]
  - @mysten/sui@2.22.0

## 0.11.7

### Patch Changes

- Updated dependencies [da78e18]
  - @mysten/sui@2.21.0

## 0.11.6

## 0.11.5

## 0.11.4

## 0.11.3

## 0.11.2

### Patch Changes

- Updated dependencies [7452835]
  - @mysten/sui@2.20.0

## 0.11.1

### Patch Changes

- Updated dependencies [2be98ce]
  - @mysten/sui@2.19.0

## 0.11.0

### Minor Changes

- bbf63cb: Add `typeTag` and `resolveTypeTag` methods to the generated `MoveStruct`, `MoveEnum`, and
  `MoveTuple` classes.

  - `typeTag(options?)` builds the type tag string for a generated type. `typeArguments` is the full
    positional list of type arguments in Move declaration order; each entry is a type tag string,
    another `typeTag()` result, or a BCS type (its name is used). Types with unfilled phantom
    parameters require `typeArguments` at compile time, and argument arity is validated at runtime.
  - `resolveTypeTag({ client, ... })` builds the tag, resolves MVR names through
    `client.core.mvr.resolveType`, and returns the normalized address-only form suitable for queries
    and comparisons against on-chain data.

- bbf63cb: Updated dependencies

### Patch Changes

- Updated dependencies [b093d05]
- Updated dependencies [bbf63cb]
- Updated dependencies [4ca4c66]
  - @mysten/sui@2.18.0
  - @mysten/bcs@2.1.0

## 0.10.6

### Patch Changes

- f7de3e5: Restore docs in published tarballs.
- Updated dependencies [f7de3e5]
  - @mysten/bcs@2.0.5
  - @mysten/sui@2.16.2

## 0.10.5

### Patch Changes

- 9e067cf: Validate the new per-package release flow end-to-end across every public @mysten package.
  No functional changes — empty patch bump to force the orchestrator to dispatch every
  release-<pkg>.yml workflow with `dry_run=false` so each package publishes via OIDC trusted
  publishing.
- Updated dependencies [9e067cf]
  - @mysten/bcs@2.0.4
  - @mysten/sui@2.16.1

## 0.10.4

### Patch Changes

- a08916e: Fix `sui-ts-codegen generate <path>` against fresh `sui move new` packages: the CLI now
  propagates non-zero exit codes (was always exiting 0 on failure), the path-arg branch parses
  `packageName` from `Move.toml` instead of using the raw path string, and the "Could not identify
  main package directory" error now includes actionable remediation.

## 0.10.3

### Patch Changes

- bb8d26a: Fix three latent type errors in the generated `utils/index.ts` that surfaced for
  consumers with `noUncheckedIndexedAccess: true`:
  - `getPureBcsSchema(structTag.typeParams[0])` passed `TypeTag | undefined` to a parameter typed
    `string | TypeTag`. Now null-checks the inner tag before passing it.
  - `argTypes[i]` was redundantly re-indexed inside a `for…of entries()` loop, returning
    `string | null | undefined` and being passed back to `getPureBcsSchema`. Switched to the loop
    variable, which is `string | null`.
  - `MoveStruct.get()` returned the destructured `[res]` from `getMany([objectId])` without
    asserting it was defined. Now throws if no object was returned.

  The codegen test suite gained a `tsc`-based check that compiles the generated `utils/index.ts`
  under strict + `noUncheckedIndexedAccess`, so embedded-template type bugs are caught before
  release rather than by downstream consumers.

  All consumer packages (`payment-kit`, `pas`, `walrus`, `suins`, `deepbook-v3`, `kiosk`) have been
  regenerated with the fix.

## 0.10.2

### Patch Changes

- cdea2b8: Fix off-by-one in utils/ import paths for multi-segment package names. Generated modules
  imported utils as `../utils/index.js`, anchored to a virtual single-segment package directory.
  When `packageName` contains a slash (e.g. callers nesting output under `move/<pkg>/` to mirror
  Move source layout), the import resolved into a sibling subdirectory of `outputDir` instead of to
  the actual `outputDir/utils/`. Utils imports are now anchored at the codegen output root, so they
  work regardless of `packageName` depth.

## 0.10.1

### Patch Changes

- 93dd1ff: Fix two codegen bugs:
  - For functions with no Move arguments and no type parameters (e.g. `std::address::length`), the
    generated wrapper used `options: NameOptions = {}` even when `package: string` was required on
    the options interface. The `= {}` default no longer applies when `package` is required (i.e.
    when no MVR name/address is configured).
  - For local packages whose `[package].name` in `Move.toml` differs from the address label in
    `[addresses]` (e.g. `name = "managed_coin"` with `[addresses].token_studio = "0x0"`), the prune
    logic identified the main package dir by `[package].name` and silently dropped the package's own
    modules. The main package dir is now resolved by intersecting the labels in the local
    Move.toml's `[addresses]` table with the summary subdirectories.

## 0.10.0

### Minor Changes

- c96956e: Fix codegen for upgraded on-chain package IDs (only `utils/` was emitted) and use each
  type's introducing package version for BCS type names. Type origins are read per-(package, module)
  from the summary metadata, so structs added in upgrades — for both the root package and any
  upgraded deps — render with their correct on-chain address.

  Adds an `errorClass` config option to swap the built-in `Error` thrown by
  `normalizeMoveArguments`.

## 0.9.0

### Minor Changes

- e9570a1: Function parameters whose shape can't be built from a plain TS value (non-`key` struct or
  enum, `vector<KeyStruct>`, etc.) now render as `TransactionArgument` instead of
  `RawTransactionArgument<string>`, forcing callers to pass a value from a prior Move call or
  `tx.makeMoveVec(...)`. `MoveModuleBuilder.includeType`/`includeTypes` no longer take a
  `moduleBuilders` record — construct a shared `ModuleRegistry` and pass it to each builder instead.

### Patch Changes

- Updated dependencies [6adc085]
- Updated dependencies [b1bf49a]
  - @mysten/sui@2.16.0

## 0.8.5

### Patch Changes

- 23fee00: Fix vector type codegen for union inner types (e.g. `vector<u64>`) by using `Array<T>`
  instead of `T[]` to prevent incorrect TypeScript type parsing when T is a union type.

## 0.8.4

### Patch Changes

- 6fd995d: Use type imports in generated code for verbatimModuleSyntax compatibility

## 0.8.3

### Patch Changes

- 43e69f8: Add embedded LLM-friendly docs to published packages
- Updated dependencies [43e69f8]
- Updated dependencies [e51dc5d]
  - @mysten/bcs@2.0.3
  - @mysten/sui@2.8.0

## 0.8.2

### Patch Changes

- 3d53583: Improve typing of generated bcs tuples

## 0.8.1

### Patch Changes

- 99d1e00: Add default export condition
- Updated dependencies [99d1e00]
  - @mysten/bcs@2.0.2
  - @mysten/sui@2.3.2

## 0.8.0

### Minor Changes

- fcbf952: - Fix phantom type parameter index mismatch when generating BCS types for structs with
  phantom types followed by non-phantom types
  - Include phantom type parameters in generated MoveStruct names (e.g., `Pair<T, phantom U>`
    instead of just `Pair<T>`)
  - Add `includePhantomTypeParameters` config option to generate BCS types that include phantom type
    parameters as function arguments
  - Remove invalid `--yes` flag from `sui move summary` CLI calls

### Patch Changes

- Updated dependencies [724a13a]
- Updated dependencies [fcbf952]
  - @mysten/sui@2.3.0

## 0.7.0

### Minor Changes

- 03d43fa: Add `generate` option to package config for controlling type and function generation.
  Replaces the old `modules` and `include` package-level properties with a unified
  `generate: { types, functions, modules }` structure. Add CLI flags `--modules`, `--noTypes`,
  `--noFunctions`, and `--private` to override generation options from the command line.
- 6000f4e: Add flag --yes to sui move summary to not block CI pipelines

### Patch Changes

- Updated dependencies [6125fbd]
  - @mysten/sui@2.2.0

## 0.6.0

### Minor Changes

- e00788c: Add automatic import aliasing to resolve naming conflicts and configurable import
  extensions.

  **Import Conflict Resolution:** When Move contracts define structs, enums, or functions with names
  that conflict with SDK imports (e.g., `Transaction`, `BcsType`, `bcs`, `MoveStruct`,
  `normalizeMoveArguments`), the codegen now automatically aliases the SDK imports to avoid
  TypeScript compilation errors while preserving the user's original type names.

  **Import Extension Configuration:** Added `importExtension` option to control file extensions in
  generated import statements:
  - Config file: `importExtension: '.js' | '.ts' | ''`
  - CLI: `--import-extension .js|.ts|none`

  This allows compatibility with different bundler/runtime configurations:
  - `.js` (default): ESM compatible for Node.js
  - `.ts`: For Bun, Deno, or bundlers that handle .ts imports directly
  - `''` (none): For bundlers that don't require extensions

- e00788c: Update to use SuiJsonRpcClient instead of SuiClient

  Updated all type signatures, internal usages, examples, and documentation to use
  `SuiJsonRpcClient` from `@mysten/sui/jsonRpc` instead of the deprecated `SuiClient` from
  `@mysten/sui/client`.

### Patch Changes

- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
  - @mysten/sui@2.0.0
  - @mysten/bcs@2.0.0

## 0.5.13

### Patch Changes

- 40f7878: Fix hasFunctions() to respect privateMethods configuration

  This change fixes a bug where modules with only entry functions (no types or public functions)
  were not being generated even when privateMethods was set to 'entry'. The hasFunctions() method
  now checks the #includedFunctions set instead of only looking for public functions, ensuring
  consistency with the privateMethods option added in version 0.5.0.

## 0.5.12

### Patch Changes

- Updated dependencies [29e8b92]
  - @mysten/sui@1.45.2

## 0.5.11

### Patch Changes

- Updated dependencies [e3811f1]
  - @mysten/sui@1.45.1

## 0.5.10

### Patch Changes

- baf3a35: Fix hasFunctions() to respect privateMethods configuration

  This change fixes a bug where modules with only entry functions (no types or public functions)
  were not being generated even when privateMethods was set to 'entry'. The hasFunctions() method
  now checks the #includedFunctions set instead of only looking for public functions, ensuring
  consistency with the privateMethods option added in version 0.5.0.

- Updated dependencies [88bdbac]
  - @mysten/sui@1.45.0

## 0.5.9

### Patch Changes

- Updated dependencies [44d9b4f]
  - @mysten/sui@1.44.0

## 0.5.8

### Patch Changes

- Updated dependencies [89fa2dc]
  - @mysten/bcs@1.9.2
  - @mysten/sui@1.43.2

## 0.5.7

### Patch Changes

- Updated dependencies [a37829f]
  - @mysten/bcs@1.9.1
  - @mysten/sui@1.43.1

## 0.5.6

### Patch Changes

- Updated dependencies [f3b19a7]
- Updated dependencies [f3b19a7]
- Updated dependencies [bf9f85c]
  - @mysten/sui@1.43.0
  - @mysten/bcs@1.9.0

## 0.5.5

### Patch Changes

- Updated dependencies [98c8a27]
  - @mysten/sui@1.42.0

## 0.5.4

### Patch Changes

- Updated dependencies [a17c337]
- Updated dependencies [d554cd2]
- Updated dependencies [04fcfbc]
  - @mysten/bcs@1.8.1
  - @mysten/sui@1.41.0

## 0.5.3

### Patch Changes

- Updated dependencies [f5fc0c0]
  - @mysten/sui@1.40.0

## 0.5.2

### Patch Changes

- Updated dependencies [a9f9035]
  - @mysten/sui@1.39.1

## 0.5.1

### Patch Changes

- 24e6b36: Optional struct generation should be bcs.option instead of bcs.vector
- Updated dependencies [ca92487]
- Updated dependencies [5ab3c0a]
  - @mysten/sui@1.39.0

## 0.5.0

### Minor Changes

- 223d075: Add option to codegen private functions which defaults to generating only private entry
  functions
- ea1ac70: Update dependencies and improve support for typescript 5.9

### Patch Changes

- Updated dependencies [3c1741f]
- Updated dependencies [ea1ac70]
  - @mysten/sui@1.38.0
  - @mysten/bcs@1.8.0

## 0.4.5

### Patch Changes

- 78bd0e9: Update codegen arg normalization for object args
- Updated dependencies [c689b98]
- Updated dependencies [5b9ff1a]
  - @mysten/sui@1.37.6

## 0.4.4

### Patch Changes

- Updated dependencies [3980d04]
  - @mysten/sui@1.37.5

## 0.4.3

### Patch Changes

- Updated dependencies [6b03e57]
  - @mysten/sui@1.37.4

## 0.4.2

### Patch Changes

- Updated dependencies [8ff1471]
  - @mysten/sui@1.37.3

## 0.4.1

### Patch Changes

- Updated dependencies [660377c]
  - @mysten/sui@1.37.2

## 0.4.0

### Minor Changes

- 22d727d: Execute `sui move summary` when generating code

## 0.3.0

### Minor Changes

- 33230ed: Add typenames to exported bcs types
- 33230ed: Export non-generic BCS types directly rather than wrapping with a function
- 33230ed: Use new MoveStruct, MoveEnum, and MoveTuple classes for bcs types

### Patch Changes

- Updated dependencies [33230ed]
- Updated dependencies [33230ed]
- Updated dependencies [33230ed]
  - @mysten/bcs@1.7.0
  - @mysten/sui@1.37.1

## 0.2.5

### Patch Changes

- Updated dependencies [72168f0]
  - @mysten/sui@1.37.0

## 0.2.4

### Patch Changes

- Updated dependencies [44354ab]
  - @mysten/sui@1.36.2

## 0.2.3

### Patch Changes

- Updated dependencies [c76ddc5]
  - @mysten/sui@1.36.1

## 0.2.2

### Patch Changes

- 319e234: Update arg fields' naming when an std arg is featured

## 0.2.1

### Patch Changes

- 1c4a82d: update links in package.json
- 470e3a7: Update codegen args' normalization
- Updated dependencies [1c4a82d]
- Updated dependencies [783bb9e]
- Updated dependencies [783bb9e]
- Updated dependencies [5cbbb21]
  - @mysten/bcs@1.6.4
  - @mysten/sui@1.36.0

## 0.2.0

### Minor Changes

- 4ee5185: remove init function for generated modules. package addresses are now passed into move
  calls or resolved via mvr
- 4ee5185: Filter out well-known objects from move calls (clock, random, system, denyList)
- 4ee5185: Allow move arguments to be passed as objects

### Patch Changes

- 888afe6: Fix falsy args
- 4ee5185: Add argument interfaces for move calls
- Updated dependencies [888afe6]
  - @mysten/sui@1.35.0

## 0.1.0

### Minor Changes

- f3f2a08: Add support for config files and update cli to use positional args for packages to allow
  for easier globbing

## 0.0.1

### Patch Changes

- c0560fe: Fix check for context arg
- c0560fe: remove support for generating from bytecode
- Updated dependencies [3fb7a83]
  - @mysten/sui@1.34.0
