// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

// Run with `pnpm codegen:aliases`. `@mysten/codegen` depends on this package, so it is run from its
// source rather than declared as a dependency.
import type { SuiCodegenConfig } from '../codegen/src/config.js';

const config: SuiCodegenConfig = {
	output: './src/aliases/contracts',
	suiImportPath: './src',
	pruneUtils: true,
	packages: [
		{
			package: '0x0000000000000000000000000000000000000000000000000000000000000002',
			packageName: '0x2',
			network: 'testnet',
			generate: {
				modules: {
					address_alias: { functions: ['enable', 'add', 'remove'], types: false },
				},
			},
		},
	],
};

export default config;
