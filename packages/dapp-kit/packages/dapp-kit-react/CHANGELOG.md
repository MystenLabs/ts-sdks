# @mysten/dapp-kit-react

## 3.0.7

## 3.0.6

## 3.0.5

## 3.0.4

## 3.0.3

## 3.0.2

## 3.0.1

## 3.0.0

### Major Changes

- f43f64d: Depend on `@mysten/dapp-kit-core` 2.0, which requires `@mysten/sui@^3`.

### Patch Changes

- Updated dependencies [2cb1611]
  - @mysten/dapp-kit-core@2.0.0

## 2.1.45

## 2.1.44

## 2.1.43

## 2.1.42

## 2.1.41

## 2.1.40

## 2.1.39

## 2.1.38

## 2.1.37

## 2.1.36

## 2.1.35

## 2.1.34

## 2.1.33

## 2.1.32

## 2.1.31

## 2.1.30

## 2.1.29

## 2.1.28

## 2.1.27

## 2.1.26

## 2.1.25

## 2.1.24

## 2.1.23

## 2.1.22

## 2.1.21

## 2.1.20

### Patch Changes

- f2f7048: Upgrade workspace dependencies, remove the legacy dapp-kit package, and migrate the
  remaining consumers to the current gRPC-based dapp-kit. Remove the legacy API reference while
  retaining the migration guide and deprecation notice.

## 2.1.19

## 2.1.18

## 2.1.17

## 2.1.16

## 2.1.15

## 2.1.14

## 2.1.13

## 2.1.12

## 2.1.11

## 2.1.10

## 2.1.9

## 2.1.8

## 2.1.7

## 2.1.6

## 2.1.5

## 2.1.4

## 2.1.3

## 2.1.2

### Patch Changes

- Updated dependencies [0c3eec4]
  - @mysten/dapp-kit-core@1.6.0

## 2.1.1

### Patch Changes

- Updated dependencies [8a03101]
  - @mysten/dapp-kit-core@1.5.0

## 2.1.0

### Minor Changes

- bbf63cb: Updated dependencies

### Patch Changes

- Updated dependencies [bbf63cb]
  - @mysten/dapp-kit-core@1.4.0

## 2.0.3

### Patch Changes

- f7de3e5: Restore docs in published tarballs.
- Updated dependencies [f7de3e5]
  - @mysten/dapp-kit-core@1.3.2

## 2.0.2

### Patch Changes

- 9e067cf: Validate the new per-package release flow end-to-end across every public @mysten package.
  No functional changes — empty patch bump to force the orchestrator to dispatch every
  release-<pkg>.yml workflow with `dry_run=false` so each package publishes via OIDC trusted
  publishing.
- Updated dependencies [9e067cf]
  - @mysten/dapp-kit-core@1.3.1

## 2.0.1

### Patch Changes

- 43e69f8: Add embedded LLM-friendly docs to published packages
- Updated dependencies [43e69f8]
- Updated dependencies [a7237ff]
  - @mysten/dapp-kit-core@1.2.0

## 2.0.0

### Major Changes

- 2b8355b: Move `ConnectButton` and `ConnectModal` to a new `@mysten/dapp-kit-react/ui` subpath
  export to avoid loading the `@webcomponents/scoped-custom-element-registry` polyfill when only
  using hooks and providers.

  **Breaking change:** Update imports from:

  ```ts
  import { ConnectButton, ConnectModal } from '@mysten/dapp-kit-react';
  ```

  to:

  ```ts
  import { ConnectButton, ConnectModal } from '@mysten/dapp-kit-react/ui';
  ```

### Patch Changes

- Updated dependencies [3dde32f]
  - @mysten/dapp-kit-core@1.1.1

## 1.1.0

### Minor Changes

- 7011028: feat: export react context and account signer

### Patch Changes

- Updated dependencies [7011028]
- Updated dependencies [ded6fd2]
  - @mysten/dapp-kit-core@1.1.0

## 1.0.2

### Patch Changes

- 99d1e00: Add default export condition
- Updated dependencies [99d1e00]
  - @mysten/dapp-kit-core@1.0.4

## 1.0.1

### Patch Changes

- 86a0e0f: Add READMEs for dapp-kit-core and dapp-kit-react packages.
- Updated dependencies [86a0e0f]
  - @mysten/dapp-kit-core@1.0.1

## 1.0.0

### Major Changes

- e00788c: Initial release

### Patch Changes

- Updated dependencies [e00788c]
  - @mysten/dapp-kit-core@1.0.0
