# @mysten/aws-kms-signer

## 0.5.1

## 0.5.0

### Minor Changes

- d210e71: Support ML-DSA-65 (`ML_DSA_65`) and P-384 (`ECC_NIST_P384`) keys in `AwsKmsSigner`.
  Requires `@mysten/sui` 3.2.0 or later.

## 0.4.6

## 0.4.5

## 0.4.4

## 0.4.3

## 0.4.2

## 0.4.1

## 0.4.0

### Minor Changes

- f43f64d: Require `@mysten/sui@^3` as a peer dependency.

## 0.3.35

## 0.3.34

## 0.3.33

## 0.3.32

## 0.3.31

## 0.3.30

## 0.3.29

## 0.3.28

## 0.3.27

## 0.3.26

## 0.3.25

## 0.3.24

## 0.3.23

## 0.3.22

## 0.3.21

## 0.3.20

## 0.3.19

## 0.3.18

## 0.3.17

## 0.3.16

## 0.3.15

### Patch Changes

- f2f7048: Upgrade workspace dependencies, remove the legacy dapp-kit package, and migrate the
  remaining consumers to the current gRPC-based dapp-kit. Remove the legacy API reference while
  retaining the migration guide and deprecation notice.

## 0.3.14

## 0.3.13

## 0.3.12

## 0.3.11

## 0.3.10

## 0.3.9

## 0.3.8

## 0.3.7

## 0.3.6

## 0.3.5

## 0.3.4

## 0.3.3

## 0.3.2

## 0.3.1

## 0.3.0

### Minor Changes

- 9db8f64: Support a pluggable credential provider in `AwsKmsClient` / `AwsKmsSigner`.

  `AwsClientOptions` now accepts an optional async `credentials` provider (compatible with the
  providers from `@aws-sdk/credential-providers`, e.g. `fromNodeProviderChain()`). When supplied,
  credentials are resolved before each request instead of being captured statically at construction.
  This enables the standard AWS credential provider chain (SSO, IAM roles, container/instance
  metadata) and lets temporary credentials refresh automatically — previously the only option was
  static `accessKeyId`/`secretAccessKey`, which cannot refresh and break when the underlying session
  expires.

  Static credentials continue to work unchanged, so this is fully backwards compatible. New
  `AwsCredentialIdentity` and `AwsCredentialProvider` types are exported.

- 9db8f64: Add Ed25519 support to `AwsKmsSigner`.

  `AwsKmsClient.getPublicKey` now recognizes the `ECC_NIST_EDWARDS25519` key spec and returns an
  `Ed25519PublicKey`, and `AwsKmsSigner.sign` signs with the `ED25519_SHA_512` algorithm for Ed25519
  keys. Ed25519 signatures are returned as raw 64-byte values, so the DER parsing and low-S
  normalization used for the ECDSA curves is skipped.

  This lets AWS KMS sign for Sui's native Ed25519 scheme — previously only `Secp256k1`
  (`ECC_SECG_P256K1`) and `Secp256r1` (`ECC_NIST_P256`) keys were supported.

## 0.2.2

## 0.2.1

## 0.2.0

### Minor Changes

- bbf63cb: Updated dependencies

## 0.1.2

### Patch Changes

- f7de3e5: Restore docs in published tarballs.
- Updated dependencies [f7de3e5]
  - @mysten/sui@2.16.2

## 0.1.1

### Patch Changes

- 9e067cf: Validate the new per-package release flow end-to-end across every public @mysten package.
  No functional changes — empty patch bump to force the orchestrator to dispatch every
  release-<pkg>.yml workflow with `dry_run=false` so each package publishes via OIDC trusted
  publishing.
- Updated dependencies [9e067cf]
  - @mysten/sui@2.16.1

## 0.1.0

### Minor Changes

- 75a32c1: Initial release. Sui signer using AWS KMS, previously available via
  `@mysten/signers/aws`.
