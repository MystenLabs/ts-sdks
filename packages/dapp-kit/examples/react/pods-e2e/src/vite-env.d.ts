// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

/// <reference types="vite/client" />

interface ImportMetaEnv {
	/** Where Pods runs. Defaults to the local Pods app. */
	readonly VITE_PODS_ORIGIN?: string;
	/** Where Slush web runs. Defaults to production. */
	readonly VITE_SLUSH_ORIGIN?: string;
}
