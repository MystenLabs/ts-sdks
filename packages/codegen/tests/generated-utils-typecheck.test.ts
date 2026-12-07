// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import ts from 'typescript';
import { getUtilsContent } from '../src/generate-utils.js';

// Type-check the generated `utils/index.ts` content against the strictest reasonable consumer
// tsconfig (project `strict` + `noUncheckedIndexedAccess`). The utils content lives inside a
// JS template literal in `generate-utils.ts`, so it is invisible to the codegen package's own
// `tsc --noEmit` — without this test, embedded-TS bugs only surface when downstream consumers
// with strict tsconfigs build the generated output.
//
// The temp file is written under `tests/` so module resolution finds `@mysten/sui` via the
// codegen package's own `node_modules` (workspace symlinks).
describe('generated utils/index.ts typechecks', () => {
	// `ts.createProgram` plus `getPreEmitDiagnostics` over the @mysten/sui type tree
	// runs ~700ms locally but pushes past vitest's 5s default on CI. Give it room.
	// Each pruned variant must also compile with no unused imports, which checks that every helper
	// declares the SDK imports and other helpers it uses.
	// A custom error class, imported only when a kept helper throws.
	const errorClass = { name: 'CustomError', source: './__generated_utils_error.js' };
	const variants: [string, string | undefined, typeof errorClass?][] = [
		['all', undefined],
		['all_custom_error', undefined, errorClass],
		['RawTransactionArgument_custom_error', 'RawTransactionArgument', errorClass],
		...[
			'RawTransactionArgument',
			'GetOptions',
			'GetManyOptions',
			'getPureBcsSchema',
			'normalizeMoveArguments',
			'ConfigResolverContext',
			'ConfigObjectValue',
			'ConfigValue',
			'MoveStruct',
			'MoveEnum',
			'MoveTuple',
		].map((helper): [string, string] => [helper, helper]),
	];

	it('passes strict + noUncheckedIndexedAccess', { timeout: 60_000 }, async () => {
		const tempPaths = variants.map(([name]) =>
			join(__dirname, `__generated_utils_typecheck_${name}.ts`),
		);
		const errorPath = join(__dirname, '__generated_utils_error.ts');
		await writeFile(errorPath, 'export class CustomError extends Error {}\n');
		await Promise.all(
			variants.map(([, helper, error], i) =>
				writeFile(tempPaths[i], getUtilsContent(error, helper ? { helpers: [helper] } : {})),
			),
		);

		try {
			const program = ts.createProgram({
				rootNames: tempPaths,
				options: {
					target: ts.ScriptTarget.ES2020,
					module: ts.ModuleKind.NodeNext,
					moduleResolution: ts.ModuleResolutionKind.NodeNext,
					// Mirror tsconfig.shared.json's strictness so consumer-build failures (e.g.
					// TS6133 unused locals) are caught here, plus `noUncheckedIndexedAccess` for
					// the strictest reasonable consumer.
					strict: true,
					noUnusedLocals: true,
					noUnusedParameters: true,
					noImplicitReturns: true,
					noFallthroughCasesInSwitch: true,
					noUncheckedIndexedAccess: true,
					noEmit: true,
					skipLibCheck: true,
					esModuleInterop: true,
					resolveJsonModule: true,
					lib: ['lib.es2020.d.ts', 'lib.dom.d.ts'],
				},
			});

			const diagnostics = ts
				.getPreEmitDiagnostics(program)
				.filter((d) => d.file && tempPaths.includes(d.file.fileName));

			const messages = diagnostics.map((d) => {
				const text = ts.flattenDiagnosticMessageText(d.messageText, '\n');
				if (d.file && d.start !== undefined) {
					const { line, character } = d.file.getLineAndCharacterOfPosition(d.start);
					return `[${d.file.fileName.split('/').pop()}:${line + 1}:${character + 1}] ${text}`;
				}
				return text;
			});

			expect(messages, `Generated utils/index.ts has type errors:\n${messages.join('\n')}`).toEqual(
				[],
			);
		} finally {
			await Promise.all([...tempPaths, errorPath].map((path) => rm(path, { force: true })));
		}
	});
});
