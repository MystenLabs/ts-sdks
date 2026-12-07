// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import type { ErrorClassConfig } from './config.js';

const ERROR_CLASS_SENTINEL = '__ERROR_CLASS__';

/** `@mysten/sui` subpaths the utils file imports, in emitted order, with their names in order. */
const SDK_IMPORTS = {
	bcs: [
		'bcs',
		'type BcsType',
		'type TypeTag',
		'TypeTagSerializer',
		'BcsStruct',
		'BcsEnum',
		'BcsTuple',
	],
	utils: ['normalizeStructTag', 'normalizeSuiAddress'],
	transactions: ['type TransactionArgument', 'type TransactionObjectArgument', 'isArgument'],
	client: ['type ClientWithCoreApi', 'type SuiClientTypes'],
} as const;

type SdkSubpath = keyof typeof SDK_IMPORTS;

interface UtilsPiece {
	name: string;
	/** Names generated code can import from this piece. */
	exports: string[];
	/** `@mysten/sui` names the piece uses, by subpath. */
	sdk: Partial<Record<SdkSubpath, string[]>>;
	/** Other pieces the piece uses. */
	requires: string[];
	/** Pieces in a section are preceded by its header comment. */
	section?: string;
	code: string;
}

export interface UtilsContentOptions {
	/**
	 * Names the generated modules import from utils. Only the helpers providing them, and the
	 * helpers those use, are emitted. Omit to emit every helper.
	 */
	helpers?: Iterable<string>;
	/** Import specifier for a `@mysten/sui` subpath. Defaults to `@mysten/sui/<subpath>`. */
	sdkModule?: (subpath: string) => string;
}

export function getUtilsContent(
	errorClass?: ErrorClassConfig,
	{ helpers, sdkModule = (subpath) => `@mysten/sui/${subpath}` }: UtilsContentOptions = {},
): string {
	const included = helpers ? requiredPieces(helpers) : new Set(PIECES.map((p) => p.name));
	const pieces = PIECES.filter((piece) => included.has(piece.name));

	const useDefault = !errorClass || errorClass.name === 'Error';
	const usesError = pieces.some((piece) => piece.code.includes(ERROR_CLASS_SENTINEL));
	const errorImport =
		useDefault || !usesError
			? ''
			: `import { ${errorClass.name} } from ${JSON.stringify(errorClass.source)};\n`;
	const errorName = useDefault ? 'Error' : errorClass.name;

	const imports = (Object.keys(SDK_IMPORTS) as SdkSubpath[]).flatMap((subpath) => {
		const used = new Set(pieces.flatMap((piece) => piece.sdk[subpath] ?? []));
		const names = SDK_IMPORTS[subpath].filter((name) => used.has(name));
		return names.length ? [importStatement(names, sdkModule(subpath))] : [];
	});

	let body = '';
	let section: string | undefined;
	for (const piece of pieces) {
		if (piece.section && piece.section !== section) body += SECTION_HEADERS[piece.section];
		section = piece.section;
		body += piece.code;
	}

	const content = `${errorImport}\n${imports.join('\n')}\n\n${body.trimEnd()}\n`;
	return content.replaceAll(ERROR_CLASS_SENTINEL, errorName);
}

/** The pieces providing `helpers`, plus everything they require. */
function requiredPieces(helpers: Iterable<string>): Set<string> {
	const byExport = new Map(PIECES.flatMap((piece) => piece.exports.map((name) => [name, piece])));
	const byName = new Map(PIECES.map((piece) => [piece.name, piece]));
	const result = new Set<string>();
	const visit = (piece: UtilsPiece) => {
		if (result.has(piece.name)) return;
		result.add(piece.name);
		piece.requires.forEach((name) => visit(byName.get(name)!));
	};
	for (const helper of helpers) {
		const piece = byExport.get(helper);
		if (!piece) throw new Error(`Unknown utils helper ${helper}`);
		visit(piece);
	}
	return result;
}

/** One import, on one line when it fits in 100 columns, as prettier would print it. */
function importStatement(names: readonly string[], specifier: string) {
	const line = `import { ${names.join(', ')} } from '${specifier}';`;
	return line.length <= 100
		? line
		: `import {\n${names.map((name) => `\t${name},\n`).join('')}} from '${specifier}';`;
}

const SECTION_HEADERS: Record<string, string> = {
	config: /* ts */ `/* -------------------------- Config-mapped arguments -------------------------- */

`,
	typeTags: /* ts */ `/* -------------------------- Move type tags -------------------------- */

`,
};

const PIECES: UtilsPiece[] = [
	{
		name: 'addresses',
		exports: [],
		sdk: { utils: ['normalizeSuiAddress'] },
		requires: [],
		code: /* ts */ `const MOVE_STDLIB_ADDRESS = normalizeSuiAddress('0x1');
const SUI_FRAMEWORK_ADDRESS = normalizeSuiAddress('0x2');

`,
	},
	{
		name: 'RawTransactionArgument',
		exports: ['RawTransactionArgument'],
		sdk: { transactions: ['type TransactionArgument'] },
		requires: [],
		code: /* ts */ `export type RawTransactionArgument<T> = T | TransactionArgument;

`,
	},
	{
		name: 'getOptions',
		exports: ['GetOptions', 'GetManyOptions'],
		sdk: { client: ['type ClientWithCoreApi', 'type SuiClientTypes'] },
		requires: [],
		code: /* ts */ `export type GetOptions<Include extends Omit<SuiClientTypes.ObjectInclude, 'content'> = {}> =
	SuiClientTypes.GetObjectOptions<Include> & { client: ClientWithCoreApi };

export type GetManyOptions<Include extends Omit<SuiClientTypes.ObjectInclude, 'content'> = {}> =
	SuiClientTypes.GetObjectsOptions<Include> & { client: ClientWithCoreApi };

`,
	},
	{
		name: 'getPureBcsSchema',
		exports: ['getPureBcsSchema'],
		sdk: { bcs: ['bcs', 'type BcsType', 'type TypeTag', 'TypeTagSerializer'] },
		requires: ['addresses'],
		code: /* ts */ `export function getPureBcsSchema(typeTag: string | TypeTag): BcsType<any> | null {
	const parsedTag = typeof typeTag === 'string' ? TypeTagSerializer.parseFromStr(typeTag) : typeTag;

	if ('u8' in parsedTag) {
		return bcs.U8;
	} else if ('u16' in parsedTag) {
		return bcs.U16;
	} else if ('u32' in parsedTag) {
		return bcs.U32;
	} else if ('u64' in parsedTag) {
		return bcs.U64;
	} else if ('u128' in parsedTag) {
		return bcs.U128;
	} else if ('u256' in parsedTag) {
		return bcs.U256;
	} else if ('address' in parsedTag) {
		return bcs.Address;
	} else if ('bool' in parsedTag) {
		return bcs.Bool;
	} else if ('vector' in parsedTag) {
		const type = getPureBcsSchema(parsedTag.vector);
		return type ? bcs.vector(type) : null;
	} else if ('struct' in parsedTag) {
		const structTag = parsedTag.struct;
		const pkg = normalizeSuiAddress(structTag.address);

		if (pkg === MOVE_STDLIB_ADDRESS) {
			if (
				(structTag.module === 'ascii' || structTag.module === 'string') &&
				structTag.name === 'String'
			) {
				return bcs.String;
			}

			if (structTag.module === 'option' && structTag.name === 'Option') {
				const inner = structTag.typeParams[0];
				const type = inner ? getPureBcsSchema(inner) : null;
				return type ? bcs.option(type) : null;
			}
		}

		if (
			pkg === SUI_FRAMEWORK_ADDRESS &&
			structTag.module === 'object' &&
			(structTag.name === 'ID' || structTag.name === 'UID')
		) {
			return bcs.Address;
		}
	}

	return null;
}

`,
	},
	{
		name: 'normalizeMoveArguments',
		exports: ['normalizeMoveArguments'],
		sdk: { transactions: ['type TransactionArgument', 'isArgument'] },
		requires: ['getPureBcsSchema', 'stringify'],
		code: /* ts */ `export function normalizeMoveArguments(
	args: unknown[] | object,
	argTypes: readonly (string | null)[],
	parameterNames?: string[],
) {
	const argLen = Array.isArray(args) ? args.length : Object.keys(args).length;
	if (parameterNames && argLen !== parameterNames.length) {
		throw new __ERROR_CLASS__(
			\`Invalid number of arguments, expected \${parameterNames.length}, got \${argLen}\`,
		);
	}

	const normalizedArgs: TransactionArgument[] = [];

	let index = 0;
	for (const argType of argTypes) {
		if (argType === '0x2::clock::Clock') {
			normalizedArgs.push((tx) => tx.object.clock());
			continue;
		}

		if (argType === '0x2::random::Random') {
			normalizedArgs.push((tx) => tx.object.random());
			continue;
		}

		if (argType === '0x2::deny_list::DenyList') {
			normalizedArgs.push((tx) => tx.object.denyList());
			continue;
		}

		if (argType === '0x2::accumulator::AccumulatorRoot') {
			// Chain-wide shared singleton at a fixed address (SUI_ACCUMULATOR_ROOT_OBJECT_ID).
			normalizedArgs.push((tx) => tx.object('0xacc'));
			continue;
		}

		if (argType === '0x3::sui_system::SuiSystemState') {
			normalizedArgs.push((tx) => tx.object.system());
			continue;
		}

		let arg;
		if (Array.isArray(args)) {
			if (index >= args.length) {
				throw new __ERROR_CLASS__(
					\`Invalid number of arguments, expected at least \${index + 1}, got \${args.length}\`,
				);
			}
			arg = args[index];
		} else {
			if (!parameterNames) {
				throw new __ERROR_CLASS__(\`Expected arguments to be passed as an array\`);
			}
			const name = parameterNames[index];
			arg =
				name !== undefined && Object.prototype.hasOwnProperty.call(args, name)
					? args[name as keyof typeof args]
					: undefined;

			if (arg === undefined) {
				throw new __ERROR_CLASS__(\`Parameter \${name} is required\`);
			}
		}

		index += 1;

		if (typeof arg === 'function' || isArgument(arg)) {
			normalizedArgs.push(arg as TransactionArgument);
			continue;
		}

		const bcsType = argType === null ? null : getPureBcsSchema(argType);

		if (bcsType) {
			const bytes = bcsType.serialize(arg as never);
			normalizedArgs.push((tx) => tx.pure(bytes));
			continue;
		}

		if (typeof arg === 'string') {
			normalizedArgs.push((tx) => tx.object(arg));
			continue;
		}

		throw new __ERROR_CLASS__(\`Invalid argument \${stringify(arg)} for type \${argType}\`);
	}

	return normalizedArgs;
}

`,
	},
	{
		name: 'ConfigResolverContext',
		exports: ['ConfigResolverContext'],
		sdk: {},
		requires: [],
		section: 'config',
		code: /* ts */ `/** Context passed to config resolver functions. */
export interface ConfigResolverContext {
	/**
	 * The matched parameter's own instantiated type arguments (not the whole function's type
	 * argument tuple). Concrete instantiations are canonical type tags; generic positions pass
	 * the caller's \`typeArguments\` strings through as provided.
	 */
	typeArguments: string[];
	/** The package address the generated call will be sent to. */
	packageAddress: string;
	/** The Move module of the generated call. */
	moduleName: string;
	/** The Move function of the generated call. */
	functionName: string;
	/** The Move name of the matched parameter, when the summary includes parameter names. */
	parameterName?: string;
	/** The matched parameter's position in the generated function's arguments. */
	parameterIndex: number;
}

`,
	},
	{
		name: 'ConfigObjectValue',
		exports: ['ConfigObjectValue'],
		sdk: { transactions: ['type TransactionObjectArgument'] },
		requires: [],
		section: 'config',
		code: /* ts */ `/**
 * A non-callback transaction argument in a generated config object, used for keys whose matched
 * parameter can't be supplied as an object id string.
 */
export type ConfigObjectValue = Exclude<TransactionObjectArgument, (...args: never[]) => unknown>;

`,
	},
	{
		name: 'ConfigValue',
		exports: ['ConfigValue'],
		sdk: {},
		requires: ['ConfigObjectValue'],
		section: 'config',
		code: /* ts */ `/**
 * A plain value in a generated config object: an object id or a non-callback transaction
 * argument. Keys that can resolve multiple bindings are typed as resolver functions instead.
 */
export type ConfigValue = string | ConfigObjectValue;

`,
	},
	{
		name: 'typeTags',
		// Exports `TypeArgument` and `TypeTagOptions`, but only for the Move* classes that use them.
		exports: [],
		sdk: {
			bcs: ['type BcsType', 'TypeTagSerializer'],
			utils: ['normalizeStructTag'],
			client: ['type ClientWithCoreApi'],
		},
		requires: ['stringify'],
		section: 'typeTags',
		code: /* ts */ `/** A type argument: a type tag string, or a BCS type whose name is a Move type. */
export type TypeArgument = string | BcsType<any>;

export interface TypeTagOptions {
	package?: string;
	typeArguments?: readonly TypeArgument[];
}

/**
 * \`typeArguments\` is required when the type's name contains unfilled
 * \`phantom X\` parameters (at any depth). Everything else — argument arity,
 * position contents, and tag validity — is validated at runtime.
 */
type TypeTagParams<Name extends string> = Name extends \`\${string}phantom \${string}\`
	? [options: TypeTagOptions & { typeArguments: readonly TypeArgument[] }]
	: [options?: TypeTagOptions];

type ResolveTypeTagOptions<Name extends string> = { client: ClientWithCoreApi } & (
	Name extends \`\${string}phantom \${string}\`
		? TypeTagOptions & { typeArguments: readonly TypeArgument[] }
		: TypeTagOptions
);

const HAS_PHANTOM_REGEX = /phantom [A-Za-z_$][A-Za-z0-9_$]*/;

function splitTopLevelTypeArgs(inner: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let current = '';
	for (const char of inner) {
		if (char === ',' && depth === 0) {
			parts.push(current.trim());
			current = '';
			continue;
		}
		if (char === '<') depth++;
		if (char === '>') depth--;
		current += char;
	}
	if (current) parts.push(current.trim());
	return parts;
}

function buildTypeTag(name: string, options: TypeTagOptions | undefined): string {
	const lt = name.indexOf('<');
	const base = lt === -1 ? name : name.slice(0, lt);

	if (base.split('::').length !== 3) {
		throw new __ERROR_CLASS__(\`\${name} is not a top-level Move type\`);
	}

	let result = name;

	if (options?.typeArguments) {
		const baked = lt === -1 ? [] : splitTopLevelTypeArgs(name.slice(lt + 1, -1));
		const supplied = options.typeArguments.map((arg) => {
			if (typeof arg === 'string') {
				return arg;
			}
			if (arg && typeof arg.serialize === 'function' && typeof arg.name === 'string') {
				return arg.name;
			}
			throw new __ERROR_CLASS__(\`Invalid type argument \${stringify(arg)}\`);
		});

		if (supplied.length !== baked.length) {
			throw new __ERROR_CLASS__(
				\`Expected \${baked.length} type arguments for \${base}, got \${supplied.length}\`,
			);
		}

		result = supplied.length === 0 ? base : \`\${base}<\${supplied.join(', ')}>\`;
	}

	if (HAS_PHANTOM_REGEX.test(result)) {
		throw new __ERROR_CLASS__(
			options?.typeArguments
				? \`A type argument contains an unfilled phantom parameter in \${result}\`
				: \`Missing type arguments for \${result}\`,
		);
	}

	if (options?.package) {
		const [, ...rest] = result.split('::');
		result = [options.package, ...rest].join('::');
	}

	// fully validate address-only tags (MVR names can't be parsed as type tags)
	if (!HAS_PHANTOM_REGEX.test(result) && !/[@/]/.test(result)) {
		TypeTagSerializer.parseFromStr(result);
	}

	return result;
}

async function resolveBuiltTypeTag(
	name: string,
	options: { client: ClientWithCoreApi } & TypeTagOptions,
): Promise<string> {
	const { client, ...rest } = options;
	const { type } = await client.core.mvr.resolveType({
		type: buildTypeTag(name, rest),
	});
	return normalizeStructTag(type);
}

`,
	},
	{
		name: 'MoveStruct',
		exports: ['MoveStruct'],
		sdk: { bcs: ['BcsStruct'], client: ['type ClientWithCoreApi', 'type SuiClientTypes'] },
		requires: ['typeTags', 'getOptions'],
		section: 'typeTags',
		code: /* ts */ `export class MoveStruct<
	T extends Record<string, BcsType<any>>,
	const Name extends string = string,
> extends BcsStruct<T, Name> {
	/**
	 * Build the type tag for this struct.
	 *
	 * \`typeArguments\` is the full positional list, in Move declaration order, and
	 * is required when the struct has unfilled phantom parameters. The result may
	 * contain MVR names: those are valid in transaction \`typeArguments\`, but for
	 * queries or comparisons against on-chain data use \`resolveTypeTag\` instead.
	 */
	typeTag(...args: TypeTagParams<Name>): string {
		return buildTypeTag(this.name, args[0] as TypeTagOptions | undefined);
	}

	/**
	 * Build the type tag for this struct, then resolve any MVR names through the
	 * client (using its configured overrides and the MVR API) and return the
	 * normalized, address-only form suitable for queries and comparisons against
	 * on-chain data.
	 */
	async resolveTypeTag(options: ResolveTypeTagOptions<Name>): Promise<string> {
		return resolveBuiltTypeTag(this.name, options as { client: ClientWithCoreApi } & TypeTagOptions);
	}

	async get<Include extends Omit<SuiClientTypes.ObjectInclude, 'content' | 'json'> = {}>({
		objectId,
		...options
	}: GetOptions<Include>): Promise<
		SuiClientTypes.Object<Include & { content: true, json: true }> & { json: BcsStruct<T>['$inferType'] }
	> {
		const [res] = await this.getMany<Include>({
			...options,
			objectIds: [objectId],
		});

		if (!res) {
			throw new __ERROR_CLASS__(\`No object found for id \${objectId}\`);
		}

		return res;
	}

	async getMany<Include extends Omit<SuiClientTypes.ObjectInclude, 'content' | 'json'> = {}>({
		client,
		...options
	}: GetManyOptions<Include>): Promise<
		Array<SuiClientTypes.Object<Include & { content: true, json: true }> & { json: BcsStruct<T>['$inferType'] }>
	> {
		const response = (await client.core.getObjects({
			...options,
			include: {
				...options.include,
				content: true,
			},
		})) as SuiClientTypes.GetObjectsResponse<Include & { content: true }>;

		return response.objects.map((obj) => {
			if (obj instanceof Error) {
				throw obj;
			}

			return {
				...obj,
				json: this.parse(obj.content),
			};
		});
	}
}

`,
	},
	{
		name: 'MoveEnum',
		exports: ['MoveEnum'],
		sdk: { bcs: ['BcsEnum'], client: ['type ClientWithCoreApi'] },
		requires: ['typeTags'],
		section: 'typeTags',
		code: /* ts */ `export class MoveEnum<
	T extends Record<string, BcsType<any> | null>,
	const Name extends string,
> extends BcsEnum<T, Name> {
	/** Build the type tag for this enum. See \`MoveStruct.typeTag\` for semantics. */
	typeTag(...args: TypeTagParams<Name>): string {
		return buildTypeTag(this.name, args[0] as TypeTagOptions | undefined);
	}

	/** Build and resolve the type tag for this enum. See \`MoveStruct.resolveTypeTag\`. */
	async resolveTypeTag(options: ResolveTypeTagOptions<Name>): Promise<string> {
		return resolveBuiltTypeTag(this.name, options as { client: ClientWithCoreApi } & TypeTagOptions);
	}
}

`,
	},
	{
		name: 'MoveTuple',
		exports: ['MoveTuple'],
		sdk: { bcs: ['BcsTuple'], client: ['type ClientWithCoreApi'] },
		requires: ['typeTags'],
		section: 'typeTags',
		code: /* ts */ `export class MoveTuple<
	const T extends readonly BcsType<any>[],
	const Name extends string,
> extends BcsTuple<T, Name> {
	/** Build the type tag for this struct. See \`MoveStruct.typeTag\` for semantics. */
	typeTag(...args: TypeTagParams<Name>): string {
		return buildTypeTag(this.name, args[0] as TypeTagOptions | undefined);
	}

	/** Build and resolve the type tag for this struct. See \`MoveStruct.resolveTypeTag\`. */
	async resolveTypeTag(options: ResolveTypeTagOptions<Name>): Promise<string> {
		return resolveBuiltTypeTag(this.name, options as { client: ClientWithCoreApi } & TypeTagOptions);
	}
}

`,
	},
	{
		name: 'stringify',
		exports: [],
		sdk: {},
		requires: [],
		code: /* ts */ `function stringify(val: unknown) {
	if (typeof val === 'object') {
		return JSON.stringify(val, (_key, value) =>
			typeof value === 'bigint' ? value.toString() : value,
		);
	}
	if (typeof val === 'bigint') {
		return val.toString();
	}

	return val;
}
`,
	},
];
