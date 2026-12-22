# @mysten/seal

## 2.0.7

## 2.0.6

## 2.0.5

## 2.0.4

## 2.0.3

## 2.0.2

## 2.0.1

## 2.0.0

### Patch Changes

- faf8d74: `SessionKey.setPersonalMessageSignature` checks the signature against the session's
  address, and network errors during verification are no longer reported as an invalid signature.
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

## 1.5.4

## 1.5.3

## 1.5.2

## 1.5.1

## 1.5.0

### Minor Changes

- 0cd291e: Support address alias for seal, instead of rejecting session-key signatures if the signer
  mismatches the canonical account address.

## 1.4.19

## 1.4.18

## 1.4.17

## 1.4.16

## 1.4.15

## 1.4.14

## 1.4.13

## 1.4.12

## 1.4.11

## 1.4.10

## 1.4.9

## 1.4.8

## 1.4.7

## 1.4.6

## 1.4.5

## 1.4.4

### Patch Changes

- f2f7048: Upgrade workspace dependencies, remove the legacy dapp-kit package, and migrate the
  remaining consumers to the current gRPC-based dapp-kit. Remove the legacy API reference while
  retaining the migration guide and deprecation notice.

## 1.4.3

## 1.4.2

## 1.4.1

## 1.4.0

### Minor Changes

- 5b147a2: Add an optional `fetch` option to `SealClient`, used for all key server requests. This
  lets callers customize how requests are sent — for example send cookies with
  `credentials: 'include'` or attach your own headers — mirroring the `fetch` option of
  `SuiHTTPTransport`.

## 1.3.8

## 1.3.7

## 1.3.6

## 1.3.5

## 1.3.4

## 1.3.3

## 1.3.2

## 1.3.1

## 1.3.0

### Minor Changes

- 440a4e4: [seal] Update default for verifyKeyServers to false

## 1.2.4

## 1.2.3

## 1.2.2

## 1.2.1

## 1.2.0

### Minor Changes

- bbf63cb: Updated dependencies

### Patch Changes

- Updated dependencies [bbf63cb]
  - @mysten/bcs@2.1.0

## 1.1.3

### Patch Changes

- f7de3e5: Restore docs in published tarballs.
- Updated dependencies [f7de3e5]
  - @mysten/bcs@2.0.5
  - @mysten/sui@2.16.2

## 1.1.2

### Patch Changes

- 9e067cf: Validate the new per-package release flow end-to-end across every public @mysten package.
  No functional changes — empty patch bump to force the orchestrator to dispatch every
  release-<pkg>.yml workflow with `dry_run=false` so each package publishes via OIDC trusted
  publishing.
- Updated dependencies [9e067cf]
  - @mysten/bcs@2.0.4
  - @mysten/sui@2.16.1

## 1.1.1

### Patch Changes

- 43e69f8: Add embedded LLM-friendly docs to published packages
- Updated dependencies [43e69f8]
- Updated dependencies [e51dc5d]
  - @mysten/bcs@2.0.3
  - @mysten/sui@2.8.0

## 1.1.0

### Minor Changes

- 8957bc4: [seal] use vector instead of vecmap for partial key servers

## 1.0.1

### Patch Changes

- 99d1e00: Add default export condition
- Updated dependencies [99d1e00]
  - @mysten/bcs@2.0.2
  - @mysten/sui@2.3.2

## 1.0.0

### Minor Changes

- e00788c: remove asClientExtension static method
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

## 0.10.0

### Minor Changes

- daeecd0: Handle key server v2 and aggregator for a committee of key servers

## 0.9.6

### Patch Changes

- Updated dependencies [29e8b92]
  - @mysten/sui@1.45.2

## 0.9.5

### Patch Changes

- 2a0d7e5: More input validation and add missing docs
- Updated dependencies [e3811f1]
  - @mysten/sui@1.45.1

## 0.9.4

### Patch Changes

- Updated dependencies [88bdbac]
  - @mysten/sui@1.45.0

## 0.9.3

### Patch Changes

- Updated dependencies [44d9b4f]
  - @mysten/sui@1.44.0

## 0.9.2

### Patch Changes

- Updated dependencies [89fa2dc]
  - @mysten/bcs@1.9.2
  - @mysten/sui@1.43.2

## 0.9.1

### Patch Changes

- Updated dependencies [a37829f]
  - @mysten/bcs@1.9.1
  - @mysten/sui@1.43.1

## 0.9.0

### Minor Changes

- f3b19a7: Use bcs.byteVector and bcs.bytes instead of bcs.vector(bcs.u8()) and bcs.fixedArrray(n,
  bcs.u8()) to improve performance
- bf9f85c: deprecate asClientExtension methods

### Patch Changes

- Updated dependencies [f3b19a7]
- Updated dependencies [f3b19a7]
- Updated dependencies [bf9f85c]
  - @mysten/sui@1.43.0
  - @mysten/bcs@1.9.0

## 0.8.6

### Patch Changes

- Updated dependencies [98c8a27]
  - @mysten/sui@1.42.0

## 0.8.5

### Patch Changes

- Updated dependencies [a17c337]
- Updated dependencies [d554cd2]
- Updated dependencies [04fcfbc]
  - @mysten/bcs@1.8.1
  - @mysten/sui@1.41.0

## 0.8.4

### Patch Changes

- Updated dependencies [f5fc0c0]
  - @mysten/sui@1.40.0

## 0.8.3

### Patch Changes

- Updated dependencies [a9f9035]
  - @mysten/sui@1.39.1

## 0.8.2

### Patch Changes

- Updated dependencies [ca92487]
- Updated dependencies [5ab3c0a]
  - @mysten/sui@1.39.0

## 0.8.1

### Patch Changes

- 8d577a1: Fix generation of random BLS scalars which would fail, and likely cause encryption to
  fail, for some versions of the @noble/curves dependency.

## 0.8.0

### Minor Changes

- 4c53e73: Force scalar encoding in BLS to big-endian since versions >=1.9.6 of noble/curves changed
  the default encoding to little-endian. Encryptions created by previous versions of Seal SDK and
  with noble/curves versions >=1.9.6 might fail to `decrypt` with the default call arguments. In
  case you need to decrypt such ciphertexts, set `checkShareConsistency=false` and
  `checkLEEncoding=true` on `DecryptOptions`.

## 0.7.0

### Minor Changes

- 7c623e5: [seal] export DemType

## 0.6.0

### Minor Changes

- ea1ac70: Update dependencies and improve support for typescript 5.9

### Patch Changes

- Updated dependencies [3c1741f]
- Updated dependencies [ea1ac70]
  - @mysten/sui@1.38.0
  - @mysten/bcs@1.8.0

## 0.5.2

### Patch Changes

- cb66a10: [seal] fix apiKeyName variable

## 0.5.1

### Patch Changes

- Updated dependencies [c689b98]
- Updated dependencies [5b9ff1a]
  - @mysten/sui@1.37.6

## 0.5.0

### Minor Changes

- d1a7a5f: [seal] Mainnet release cut

### Patch Changes

- Updated dependencies [3980d04]
  - @mysten/sui@1.37.5

## 0.4.24

### Patch Changes

- Updated dependencies [6b03e57]
  - @mysten/sui@1.37.4

## 0.4.23

### Patch Changes

- b14e58e: Remove getAllowlistedKeyServers, see seal docs for available key server ids

## 0.4.22

### Patch Changes

- Updated dependencies [8ff1471]
  - @mysten/sui@1.37.3

## 0.4.21

### Patch Changes

- Updated dependencies [660377c]
  - @mysten/sui@1.37.2

## 0.4.20

### Patch Changes

- Updated dependencies [33230ed]
- Updated dependencies [33230ed]
- Updated dependencies [33230ed]
  - @mysten/bcs@1.7.0
  - @mysten/sui@1.37.1

## 0.4.19

### Patch Changes

- Updated dependencies [72168f0]
  - @mysten/sui@1.37.0

## 0.4.18

### Patch Changes

- Updated dependencies [44354ab]
  - @mysten/sui@1.36.2

## 0.4.17

### Patch Changes

- Updated dependencies [c76ddc5]
  - @mysten/sui@1.36.1

## 0.4.16

### Patch Changes

- 1c4a82d: update links in package.json
- Updated dependencies [1c4a82d]
- Updated dependencies [783bb9e]
- Updated dependencies [783bb9e]
- Updated dependencies [5cbbb21]
  - @mysten/bcs@1.6.4
  - @mysten/sui@1.36.0

## 0.4.15

### Patch Changes

- Updated dependencies [888afe6]
  - @mysten/sui@1.35.0

## 0.4.14

### Patch Changes

- Updated dependencies [3fb7a83]
  - @mysten/sui@1.34.0

## 0.4.13

### Patch Changes

- Updated dependencies [a00522b]
  - @mysten/sui@1.33.0
  - @mysten/bcs@1.6.3

## 0.4.12

### Patch Changes

- Updated dependencies [6b7deb8]
  - @mysten/sui@1.32.0

## 0.4.11

### Patch Changes

- c15d220: Use versioned key server objects
- Updated dependencies [1ff4e57]
- Updated dependencies [550e2e3]
- Updated dependencies [550e2e3]
  - @mysten/sui@1.31.0

## 0.4.10

### Patch Changes

- 5bd6ca3: Accept SealCompatibleClient for SealClient and SessionKey
- 5bd6ca3: fix(seal): throw error early if package is not first version
- Updated dependencies [5bd6ca3]
  - @mysten/sui@1.30.5

## 0.4.9

### Patch Changes

- Updated dependencies [5dce590]
- Updated dependencies [4a5aef6]
  - @mysten/sui@1.30.4

## 0.4.8

### Patch Changes

- bb7c03a: Update dependencies
- Updated dependencies [4457f10]
- Updated dependencies [bb7c03a]
  - @mysten/sui@1.30.3
  - @mysten/bcs@1.6.2

## 0.4.7

### Patch Changes

- dc1dd67: Allow MVR names in signed message

## 0.4.6

### Patch Changes

- 1926114: Require suiClient in SessionKey constructor
- 83d03f2: Add optional API key to seal client
- Updated dependencies [b265f7e]
  - @mysten/sui@1.30.2

## 0.4.5

### Patch Changes

- Updated dependencies [ec519fc]
  - @mysten/sui@1.30.1

## 0.4.4

### Patch Changes

- ee1bfd8: Better handling of weighted/duplicate key servers.
- 5264038: expose ZkLoginCompatibleClient, use ZkLoginCompatibleClient for SessionKey constructor
- Updated dependencies [2456052]
- Updated dependencies [5264038]
- Updated dependencies [2456052]
- Updated dependencies [2456052]
- Updated dependencies [2456052]
- Updated dependencies [2456052]
  - @mysten/sui@1.30.0

## 0.4.3

### Patch Changes

- d3f0e8d: Export SessionKeyType

## 0.4.2

### Patch Changes

- Updated dependencies [7e1c525]
  - @mysten/bcs@1.6.1
  - @mysten/sui@1.29.1

## 0.4.1

### Patch Changes

- 81f406a: Add more details to InvalidPTB error
- 7f108cb: feat(seal): add import export to session key
- Updated dependencies [7d66a32]
- Updated dependencies [eb91fba]
- Updated dependencies [19a8045]
  - @mysten/sui@1.29.0

## 0.4.0

### Minor Changes

- 9a94aea: Add experimental client extension support

### Patch Changes

- Updated dependencies [9a94aea]
  - @mysten/sui@1.28.2

## 0.3.9

### Patch Changes

- Updated dependencies [3cd4e53]
  - @mysten/sui@1.28.1

## 0.3.8

### Patch Changes

- Updated dependencies [2705dc8]
  - @mysten/sui@1.28.0

## 0.3.7

### Patch Changes

- Updated dependencies [5cea435]
  - @mysten/sui@1.27.1

## 0.3.6

### Patch Changes

- ad8b845: Increase max session key TTL to 30 min
- Updated dependencies [4d13ef8]
- Updated dependencies [4d13ef8]
  - @mysten/sui@1.27.0

## 0.3.5

### Patch Changes

- ed7333b: Add readme

## 0.3.4

### Patch Changes

- 7ba32a4: update dependencies
- Updated dependencies [7ba32a4]
- Updated dependencies [c3a788c]
  - @mysten/sui@1.26.1
  - @mysten/bcs@1.6.0

## 0.3.3

### Patch Changes

- Updated dependencies [906dd14]
  - @mysten/sui@1.26.0

## 0.3.2

### Patch Changes

- d899c1d: Expose EncryptedObject

## 0.3.1

### Patch Changes

- d2ef9ef: Update encryption format, and export errors

## 0.3.0

### Minor Changes

- ecc8b7e: New interfaces

## 0.2.0

### Minor Changes

- 0886b3e: export KeyServer type

## 0.1.0

### Minor Changes

- 8ca8df3: First publish

### Patch Changes

- Updated dependencies [95b1ea5]
  - @mysten/bcs@1.4.0
  - @mysten/sui@1.21.2
