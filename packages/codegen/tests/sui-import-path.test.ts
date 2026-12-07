// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { generateFromPackageSummary } from '../src/index.js';
import { getUtilsContent } from '../src/generate-utils.js';
import { configSchema, sdkModuleResolver } from '../src/config.js';
import type { PackageConfig } from '../src/config.js';

const FIXTURE_PATH = join(__dirname, 'move/testpkg');

describe('suiImportPath and pruneUtils', () => {
	let outputDir: string | undefined;

	afterEach(async () => {
		if (outputDir) await rm(outputDir, { recursive: true, force: true });
		outputDir = undefined;
	});

	async function generate(
		options: Partial<Parameters<typeof generateFromPackageSummary>[0]> & {
			generate?: PackageConfig['generate'];
		} = {},
	) {
		outputDir ??= await mkdtemp(join(tmpdir(), 'codegen-sui-import-'));
		const { generate: packageGenerate, ...rest } = options;
		await generateFromPackageSummary({
			package: {
				package: '@test/testpkg',
				path: FIXTURE_PATH,
				...(packageGenerate ? { generate: packageGenerate } : {}),
			},
			prune: true,
			outputDir: join(outputDir, 'src', 'contracts'),
			...rest,
		});
		const read = (file: string) => readFile(join(outputDir!, 'src', 'contracts', file), 'utf-8');
		return { counter: await read('testpkg/counter.ts'), utils: await read('utils/index.ts') };
	}

	it('imports @mysten/sui subpaths by default', async () => {
		const { counter, utils } = await generate();
		expect(counter).toContain("from '@mysten/sui/bcs'");
		expect(counter).toContain("from '@mysten/sui/transactions'");
		expect(utils).toContain("from '@mysten/sui/client'");
		expect(utils).toBe(getUtilsContent());
	});

	it('imports a package named by suiImportPath by subpath', async () => {
		const { counter, utils } = await generate({ suiImportPath: '@acme/sui' });
		expect(counter).toContain("from '@acme/sui/transactions'");
		expect(utils).toContain("from '@acme/sui/bcs'");
		expect(`${counter}${utils}`).not.toContain('@mysten/sui');
	});

	it('imports a relative suiImportPath relatively, from every generated file', async () => {
		// Output goes to <root>/src/contracts; `./src` resolves against configDir to <root>/src.
		outputDir = await mkdtemp(join(tmpdir(), 'codegen-sui-import-'));
		const { counter, utils } = await generate({ suiImportPath: './src', configDir: outputDir });
		// src/contracts/testpkg/counter.ts -> src/transactions/index.js
		expect(counter).toContain("from '../../transactions/index.js'");
		expect(counter).toContain("from '../../bcs/index.js'");
		// src/contracts/utils/index.ts -> src/client/index.js
		expect(utils).toContain("from '../../client/index.js'");
		expect(`${counter}${utils}`).not.toContain('@mysten/sui');
	});

	it('follows importExtension for relative SDK imports', async () => {
		outputDir = await mkdtemp(join(tmpdir(), 'codegen-sui-import-'));
		const { counter } = await generate({
			suiImportPath: './src',
			configDir: outputDir,
			importExtension: '',
		});
		expect(counter).toMatch(/from '\.\.\/\.\.\/transactions\/index'/);
	});

	it('emits only the helpers the generated code imports when pruneUtils is set', async () => {
		const { utils } = await generate({
			pruneUtils: true,
			utilsHelpers: new Set(),
			generate: { modules: { counter: { functions: ['set_value'], types: false } } },
		});
		expect(utils).toContain('export function normalizeMoveArguments(');
		// Used internally by normalizeMoveArguments.
		expect(utils).toContain('export function getPureBcsSchema(');
		expect(utils).toContain('function stringify(');
		expect(utils).not.toContain('MoveStruct');
		expect(utils).not.toContain('buildTypeTag');
		expect(utils).not.toContain('GetOptions');
		expect(utils).not.toContain('ConfigValue');
		expect(utils).not.toContain('BcsStruct');
		expect(utils).not.toContain('@mysten/sui/client');
	});

	it('keeps the helpers every package in a run needs', async () => {
		outputDir = await mkdtemp(join(tmpdir(), 'codegen-sui-import-'));
		const contracts = join(outputDir, 'contracts');
		const utilsHelpers = new Set<string>();
		const pkg = (generate: PackageConfig['generate']) => ({
			package: '@test/testpkg',
			path: FIXTURE_PATH,
			packageName: 'testpkg',
			generate,
		});
		await generateFromPackageSummary({
			package: pkg({ modules: { counter: { types: ['Counter'], functions: false } } }),
			prune: true,
			outputDir: contracts,
			pruneUtils: true,
			utilsHelpers,
		});
		await generateFromPackageSummary({
			package: pkg({ modules: { counter: { functions: ['set_value'], types: false } } }),
			prune: true,
			outputDir: contracts,
			pruneUtils: true,
			utilsHelpers,
		});
		const utils = await readFile(join(contracts, 'utils/index.ts'), 'utf-8');
		expect(utils).toContain('export class MoveStruct<');
		expect(utils).toContain('export function normalizeMoveArguments(');
	});

	it('requires a shared helper set with pruneUtils', async () => {
		await expect(generate({ pruneUtils: true })).rejects.toThrow(/pruneUtils needs utilsHelpers/);
	});

	it('imports a custom error class only when a kept helper uses it', () => {
		const errorClass = { name: 'CustomError', source: './errors.js' };
		expect(getUtilsContent(errorClass, { helpers: ['RawTransactionArgument'] })).not.toContain(
			'CustomError',
		);
		expect(getUtilsContent(errorClass, { helpers: ['normalizeMoveArguments'] })).toContain(
			'import { CustomError } from "./errors.js"',
		);
	});

	it.each(['', '@mysten/sui/', './src/', '/abs/src', 'src/lib', 'Not A Package'])(
		'rejects suiImportPath %j',
		(suiImportPath) => {
			expect(() => sdkModuleResolver({ suiImportPath })).toThrow(/Invalid suiImportPath/);
			expect(configSchema.safeParse({ output: './out', packages: [], suiImportPath }).success).toBe(
				false,
			);
		},
	);

	it.each(['@mysten/sui', 'sui-sdk', './src', '../sui/src', '.', '..'])(
		'accepts suiImportPath %j',
		(suiImportPath) => {
			expect(() => sdkModuleResolver({ suiImportPath })).not.toThrow();
			expect(configSchema.safeParse({ output: './out', packages: [], suiImportPath }).success).toBe(
				true,
			);
		},
	);

	it('rejects unknown helpers', () => {
		expect(() => getUtilsContent(undefined, { helpers: ['nope'] })).toThrow(/Unknown utils helper/);
	});
});
