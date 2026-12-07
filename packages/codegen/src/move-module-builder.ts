// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { FileBuilder } from './file-builder.js';
import { readFile } from 'node:fs/promises';
import { ModuleRegistry } from './module-registry.js';
import {
	getSafeName,
	isSupportedRawTransactionInput,
	renderResolverTypeTag,
	renderTypeSignature,
	SUI_FRAMEWORK_ADDRESS,
	SUI_SYSTEM_ADDRESS,
} from './render-types.js';
import {
	findConfigArgumentMatch,
	isContextParameter,
	normalizeAddress,
} from './config-arguments.js';
import type {
	FunctionConfigArgument,
	ParsedConfigArgument,
	TypeConfigArgument,
} from './config-arguments.js';
import { findBcsDeclarationRule, resolveBcsOverride } from './bcs-overrides.js';
import type { BcsOverrideRule } from './bcs-overrides.js';
import {
	camelCase,
	capitalize,
	formatComment,
	isWellKnownObjectParameter,
	mapToObject,
	parseTS,
	withComment,
} from './utils.js';
import type { Datatype, Fields, ModuleSummary, Type, TypeParameter } from './types/summary.js';
import { sdkModuleResolver } from './config.js';
import type { FunctionsOption, ImportExtension, TypesOption } from './config.js';
import { isAbsolute, join } from 'node:path';
import { isValidSuiObjectId } from '@mysten/sui/utils';

const IMPORT_MAP = {
	Transaction: { module: '~sui/transactions', isType: true },
	TransactionArgument: { module: '~sui/transactions', isType: true },
	BcsType: { module: '~sui/bcs', isType: true },
	bcs: { module: '~sui/bcs', isType: false },
	MoveStruct: { module: '~outputRoot/utils/index', isType: false },
	MoveTuple: { module: '~outputRoot/utils/index', isType: false },
	MoveEnum: { module: '~outputRoot/utils/index', isType: false },
	normalizeMoveArguments: { module: '~outputRoot/utils/index', isType: false },
	RawTransactionArgument: { module: '~outputRoot/utils/index', isType: true },
	ConfigValue: { module: '~outputRoot/utils/index', isType: true },
	ConfigObjectValue: { module: '~outputRoot/utils/index', isType: true },
	ConfigResolverContext: { module: '~outputRoot/utils/index', isType: true },
	TransactionObjectArgument: { module: '~sui/transactions', isType: true },
} as const;

type ImportName = keyof typeof IMPORT_MAP;

export class MoveModuleBuilder extends FileBuilder {
	summary: ModuleSummary;
	readonly registry: ModuleRegistry;
	#depsDir = './deps';
	#includedTypes: Set<string> = new Set();
	#includedFunctions: Set<string> = new Set();
	#orderedTypes: string[] = [];
	#mvrNameOrAddress?: string;
	#typeOrigins?: Record<string, string>;
	#rootPackageId?: string;
	#importNames: Partial<Record<ImportName, string>> = {};
	#importExtension: ImportExtension;
	#sdkModule: (subpath: string) => string;
	#includePhantomTypeParameters: boolean;
	#configArguments: ParsedConfigArgument[] = [];
	#packageConfigKey?: string;
	#configMatches: Map<string, Map<number, TypeConfigArgument | FunctionConfigArgument>> | null =
		null;
	#packageResolverRequiredKeys?: Set<string>;
	#packageStringlessConfigKeys?: Set<string>;
	#bcsOverrides: BcsOverrideRule[] = [];
	/** Config keys that matched at least one parameter of a rendered function. */
	readonly usedConfigKeys = new Set<string>();
	/** Config keys forced to resolver form (matched multiple parameters of one signature). */
	readonly resolverRequiredKeys = new Set<string>();
	/** Config keys bound to a parameter that can't be supplied as an object id string. */
	readonly stringlessConfigKeys = new Set<string>();

	constructor({
		mvrNameOrAddress,
		typeOrigins,
		rootPackageId,
		summary,
		registry,
		importExtension = '.js',
		includePhantomTypeParameters = false,
		sdkModule = sdkModuleResolver({ importExtension }),
	}: {
		summary: ModuleSummary;
		registry: ModuleRegistry;
		mvrNameOrAddress?: string;
		typeOrigins?: Record<string, string>;
		rootPackageId?: string;
		importExtension?: ImportExtension;
		includePhantomTypeParameters?: boolean;
		/** Import specifier for a `@mysten/sui` subpath (see `sdkModuleResolver`). */
		sdkModule?: (subpath: string) => string;
	}) {
		super();
		this.summary = summary;
		this.registry = registry;
		this.registry.register(this);
		this.#mvrNameOrAddress = mvrNameOrAddress;
		this.#typeOrigins = typeOrigins;
		this.#rootPackageId = rootPackageId;
		this.#importExtension = importExtension;
		this.#includePhantomTypeParameters = includePhantomTypeParameters;
		this.#sdkModule = sdkModule;
	}

	static async fromSummaryFile(
		file: string,
		registry: ModuleRegistry,
		mvrNameOrAddress?: string,
		importExtension?: ImportExtension,
		includePhantomTypeParameters?: boolean,
		typeOrigins?: Record<string, string>,
		rootPackageId?: string,
		sdkModule?: (subpath: string) => string,
	) {
		const summary = JSON.parse(await readFile(file, 'utf-8'));
		return new MoveModuleBuilder({
			summary,
			registry,
			mvrNameOrAddress,
			typeOrigins,
			rootPackageId,
			importExtension,
			includePhantomTypeParameters,
			sdkModule,
		});
	}

	#resolveAddress(address: string) {
		return this.registry.resolveAddress(address);
	}

	#resolveMatcherAddress(address: string) {
		return this.registry.resolveMatcherAddress(address);
	}

	#hasNamedPackage() {
		return Boolean(this.#mvrNameOrAddress && !isValidSuiObjectId(this.#mvrNameOrAddress));
	}

	#getModuleTypeName() {
		const resolvedAddress = this.#resolveAddress(this.summary.id.address);
		if (resolvedAddress === SUI_FRAMEWORK_ADDRESS) {
			return '0x2';
		} else if (resolvedAddress === SUI_SYSTEM_ADDRESS) {
			return '0x3';
		} else if (this.#hasNamedPackage()) {
			return this.#mvrNameOrAddress!;
		} else if (this.#rootPackageId) {
			return this.#rootPackageId;
		} else {
			return this.summary.id.address;
		}
	}

	#getTypePrefix(datatypeName: string): string | null {
		// MVR resolves named types independently from package call targets, so keep every type owned by
		// a named package portable across networks and upgrades. Concrete type origins are only emitted
		// when generation was explicitly pinned to a package ID.
		if (this.#hasNamedPackage()) return null;

		const originPackageId = this.#typeOrigins?.[datatypeName];
		if (originPackageId === undefined) return null;
		if (this.#resolveAddress(originPackageId) === this.#resolveAddress(this.summary.id.address)) {
			return null;
		}
		return `${originPackageId}::${this.summary.id.name}`;
	}

	#getImportName(name: ImportName): string {
		if (!this.#importNames[name]) {
			const config = IMPORT_MAP[name];
			const importSpec = config.isType ? `type ${name}` : name;
			// Add extension for relative imports (utils); `~sui/` is the SDK.
			const module = config.module.startsWith('~sui/')
				? this.#sdkModule(config.module.slice('~sui/'.length))
				: `${config.module}${this.#importExtension}`;
			this.#importNames[name] = this.addImport(module, importSpec);
		}
		return this.#importNames[name]!;
	}

	/**
	 * Configure parsed `configArguments` entries for this module's generated functions. Must be
	 * called before `renderFunctions`. `packageConfigKey` is the config key (if any) that supplies
	 * this package's call address.
	 */
	setConfigArguments(entries: ParsedConfigArgument[], packageConfigKey?: string) {
		this.#configArguments = entries;
		this.#packageConfigKey = packageConfigKey;
	}

	/**
	 * Resolver requirement and value typing for a config key are package-wide properties: a key
	 * multi-matched in any one signature must be resolver-typed everywhere it appears, so every
	 * function's `config` slice stays assignable from one shared config object. These sets are the
	 * union across all of the package's rendered modules, provided before `renderFunctions`.
	 */
	setPackageConfigKeySets(resolverRequiredKeys: Set<string>, stringlessConfigKeys: Set<string>) {
		this.#packageResolverRequiredKeys = resolverRequiredKeys;
		this.#packageStringlessConfigKeys = stringlessConfigKeys;
	}

	/**
	 * Configure parsed `bcsOverrides` entries for this module. Must be called before types are
	 * included: an overridden type short-circuits rendering, and the dependency walk uses the same
	 * renderer, so its dependencies are correctly left out of the inclusion graph.
	 */
	setBcsOverrides(rules: BcsOverrideRule[]) {
		this.#bcsOverrides = rules;
	}

	#declarationOverrideFor(name: string): BcsOverrideRule | null {
		return findBcsDeclarationRule(
			this.#bcsOverrides,
			normalizeAddress(this.#resolveAddress(this.summary.id.address)),
			this.summary.id.name,
			name,
			this.#resolveMatcherAddress(this.summary.id.address),
		);
	}

	/** The path a field-restricted override (`fields`) is matched against. */
	#sitePath(...parts: string[]): string {
		return `${this.summary.id.name}::${parts.join('.')}`;
	}

	/**
	 * The `resolveBcsOverride` hook handed to the type renderer for one field. The lookup is keyed
	 * on the type, so the renderer's own recursion applies overrides at any depth; `sitePath` is the
	 * field being rendered and stays fixed throughout that recursion.
	 */
	#bcsOverrideResolver(sitePath: string, { emitImport = true } = {}) {
		if (this.#bcsOverrides.length === 0) {
			return undefined;
		}
		return (type: Type): string | undefined => {
			const rule = resolveBcsOverride(
				this.#bcsOverrides,
				type,
				sitePath,
				(address) => this.#resolveAddress(address),
				(address) => this.#resolveMatcherAddress(address),
			);
			if (!rule) return undefined;
			// The dependency walk discards the rendered string and only needs the short-circuit;
			// importing there would add bindings for types that may never be emitted.
			return emitImport ? this.#bcsOverrideImport(rule) : rule.source.exportName;
		};
	}

	/**
	 * Import a replacement BCS type. Config-relative sources are absolute paths here; their file
	 * extension is rewritten to the run's `importExtension` so the emitted specifier matches the
	 * rest of the generated imports (a `./src/bcs/units.ts` source is imported as `units.js` by
	 * default).
	 */
	#bcsOverrideImport({ source }: BcsOverrideRule): string {
		return this.addImport(
			isAbsolute(source.module)
				? source.module.replace(/\.[cm]?ts$/, this.#importExtension)
				: source.module,
			source.exportName,
		);
	}

	/**
	 * Match `configArguments` entries against every included function's parameters, populating
	 * `usedConfigKeys`, `resolverRequiredKeys`, and `stringlessConfigKeys`. Runs as a pre-pass so
	 * package-wide key sets exist before any module emits code; `renderFunctions` reuses the cached
	 * matches.
	 */
	collectConfigMatches() {
		if (this.#configMatches) {
			return;
		}
		this.#configMatches = new Map();
		if (!this.hasFunctions() || this.#configArguments.length === 0) {
			return;
		}
		for (const [name, func] of Object.entries(this.summary.functions)) {
			if (func.macro_ || !this.#includedFunctions.has(name)) {
				continue;
			}
			const parameters = func.parameters.filter((param) => !this.isContextReference(param.type_));
			const requiredParameters = parameters.filter(
				(param) =>
					!isWellKnownObjectParameter(param.type_, (address) => this.#resolveAddress(address)),
			);
			const functionLabel = `${this.summary.id.address}::${this.summary.id.name}::${name}`;
			const matches = new Map<number, TypeConfigArgument | FunctionConfigArgument>();
			const matchesByKey = new Map<string, number>();
			requiredParameters.forEach((param, i) => {
				const match = findConfigArgumentMatch(param, this.#configArguments, {
					resolveAddress: (address) => this.#resolveAddress(address),
					resolveSymbolicAddress: (address) => this.#resolveMatcherAddress(address),
					functionLabel,
					functionRef: {
						moduleAddress: this.summary.id.address,
						moduleName: this.summary.id.name,
						functionName: name,
					},
					parameterIndex: i,
				});
				if (!match) return;
				matches.set(i, match);
				matchesByKey.set(match.key, (matchesByKey.get(match.key) ?? 0) + 1);
				this.usedConfigKeys.add(match.key);
				if (
					!isSupportedRawTransactionInput(param.type_, {
						summary: this.summary,
						registry: this.registry,
					})
				) {
					this.stringlessConfigKeys.add(match.key);
				}
			});
			// A key matching more than one parameter of one signature must be resolver-typed — a
			// single static value silently bound to two positions is almost always a bug.
			for (const [key, count] of matchesByKey) {
				if (count > 1) {
					this.resolverRequiredKeys.add(key);
				}
			}
			this.#configMatches.set(name, matches);
		}
	}

	/**
	 * The address this module's generated type tags use for `name`: the MVR name for named packages,
	 * otherwise the type-origin address when known, then the root package id or resolved summary
	 * address.
	 */
	getTypeTagAddress(name: string): string {
		if (this.#hasNamedPackage()) {
			return this.#getModuleTypeName();
		}
		const origin = this.#typeOrigins?.[name];
		if (origin) {
			return origin;
		}
		const moduleTypeName = this.#getModuleTypeName();
		return moduleTypeName.startsWith('0x') || /[@/]/.test(moduleTypeName)
			? moduleTypeName
			: this.#resolveAddress(moduleTypeName);
	}

	/**
	 * Address for a datatype appearing in a resolver-context type tag: delegate to the defining
	 * module's builder so origins and MVR names match generated BCS type names.
	 */
	#getResolverTagAddress(datatype: Datatype): string {
		const builder = this.registry.getBuilder(datatype.module.address, datatype.module.name);
		if (builder) {
			return builder.getTypeTagAddress(datatype.name);
		}
		return this.#resolveAddress(datatype.module.address);
	}

	override async getHeader() {
		if (!this.summary.doc) {
			return super.getHeader();
		}

		return `${await super.getHeader()}\n\n/*${await formatComment(this.summary.doc)}*/\n\n`;
	}

	includeFunctions(option?: FunctionsOption) {
		if (option === false) return;

		const filterByVisibility = !Array.isArray(option);
		const names = Array.isArray(option) ? option : Object.keys(this.summary.functions);
		const privateFunctions =
			typeof option === 'object' && filterByVisibility ? (option.private ?? 'entry') : 'entry';

		for (const name of names) {
			const func = this.summary.functions[name];
			if (!func) {
				throw new Error(
					`Function ${name} not found in ${this.summary.id.address}::${this.summary.id.name}`,
				);
			}

			if (func.macro_) {
				continue;
			}

			if (filterByVisibility && func.visibility !== 'Public') {
				if (privateFunctions === false) continue;
				if (privateFunctions === 'entry' && !func.entry) continue;
			}

			const safeName = getSafeName(camelCase(name));

			this.reservedNames.add(safeName);
			this.#includedFunctions.add(name);
		}
	}

	includeType(name: string) {
		if (this.#includedTypes.has(name)) {
			return;
		}

		this.#includedTypes.add(name);
		this.reservedNames.add(name);

		const struct = this.summary.structs[name];
		const enum_ = this.summary.enums[name];

		if (!struct && !enum_) {
			throw new Error(
				`Type ${name} not found in ${this.summary.id.address}::${this.summary.id.name}`,
			);
		}

		// A replaced declaration re-exports the custom type, so none of its fields are rendered.
		if (this.#declarationOverrideFor(name)) {
			this.#orderedTypes.push(name);
			return;
		}

		// Walking dependencies through the same renderer means an overridden type short-circuits
		// here exactly as it will when emitted, so its dependencies stay out of the graph.
		const includeFromField = (
			field: { type_: Type },
			typeParameters: TypeParameter[],
			sitePath: string,
		) => {
			renderTypeSignature(field.type_, {
				format: 'bcs',
				summary: this.summary,
				typeParameters,
				includePhantomTypeParameters: false,
				registry: this.registry,
				resolveBcsOverride: this.#bcsOverrideResolver(sitePath, { emitImport: false }),
				onDependency: (address, mod, depName) => {
					const builder = this.registry.getBuilder(address, mod);
					if (!builder) {
						throw new Error(`Module builder not found for ${address}::${mod}`);
					}
					builder.includeType(depName);
					return undefined;
				},
			});
		};

		if (struct) {
			Object.entries(struct.fields.fields).forEach(([fieldName, field]) =>
				includeFromField(field, struct.type_parameters, this.#sitePath(name, fieldName)),
			);
		}

		if (enum_) {
			Object.entries(enum_.variants).forEach(([variantName, variant]) =>
				Object.entries(variant.fields.fields).forEach(([fieldName, field]) =>
					includeFromField(
						field,
						enum_.type_parameters,
						this.#sitePath(name, variantName, fieldName),
					),
				),
			);
		}

		// Add after all dependencies are included to avoid declaration order issues
		this.#orderedTypes.push(name);
	}

	includeTypes(option?: TypesOption) {
		if (option === false) return;

		const names = Array.isArray(option)
			? option
			: [...Object.keys(this.summary.structs), ...Object.keys(this.summary.enums)];

		for (const name of names) {
			this.includeType(name);
		}
	}

	async renderBCSTypes() {
		const needsModuleName =
			this.hasBcsTypes() &&
			this.#orderedTypes.some(
				(name) => this.#getTypePrefix(name) === null && !this.#declarationOverrideFor(name),
			);

		if (needsModuleName) {
			this.statements.push(
				...parseTS /* ts */ `
				const $moduleName = '${this.#getModuleTypeName()}::${this.summary.id.name}';
				`,
			);
		}
		for (const name of this.#orderedTypes) {
			if (this.summary.structs[name]) {
				await this.renderStruct(name);
			} else if (this.summary.enums[name]) {
				await this.renderEnum(name);
			}
		}
	}

	hasBcsTypes() {
		return this.#includedTypes.size > 0;
	}

	hasFunctions() {
		return this.#includedFunctions.size > 0;
	}

	hasTypesOrFunctions() {
		return this.hasBcsTypes() || this.hasFunctions();
	}

	#importDependency = (address: string, mod: string): string | undefined => {
		if (address !== this.summary.id.address || mod !== this.summary.id.name) {
			return this.addStarImport(
				address === this.summary.id.address
					? `./${mod}${this.#importExtension}`
					: join(`~root`, this.#depsDir, `${address}/${mod}${this.#importExtension}`),
				mod,
			);
		}
		return undefined;
	};

	/** The BCS expression for one field. Overrides are applied by the renderer, at any depth. */
	#renderFieldBcs(
		field: { type_: Type },
		typeParameters: TypeParameter[],
		includePhantomTypeParameters: boolean,
		sitePath: string,
	): string {
		return renderTypeSignature(field.type_, {
			format: 'bcs',
			bcsImport: () => this.#getImportName('bcs'),
			summary: this.summary,
			typeParameters,
			includePhantomTypeParameters,
			registry: this.registry,
			resolveBcsOverride: this.#bcsOverrideResolver(sitePath),
			onDependency: this.#importDependency,
		});
	}

	async #renderFieldsAsStruct(
		name: string,
		{ fields }: Fields,
		typeParameters: TypeParameter[],
		includePhantomTypeParameters: boolean,
		sitePrefix: string,
	) {
		const moveStructName = this.#getImportName('MoveStruct');
		const fieldObject = await mapToObject({
			items: Object.entries(fields),
			getComment: ([_name, field]) => field.doc,
			mapper: ([fieldName, field]) => [
				fieldName,
				this.#renderFieldBcs(
					field,
					typeParameters,
					includePhantomTypeParameters,
					`${sitePrefix}.${fieldName}`,
				),
			],
		});

		return parseTS /* ts */ `new ${moveStructName}({ name: \`${name}\`, fields: ${fieldObject} })`;
	}

	async #renderFieldsAsTuple(
		name: string,
		{ fields }: Fields,
		typeParameters: TypeParameter[],
		includePhantomTypeParameters: boolean,
		sitePrefix: string,
	) {
		const moveTupleName = this.#getImportName('MoveTuple');
		const values = Object.entries(fields).map(([fieldName, field]) =>
			this.#renderFieldBcs(
				field,
				typeParameters,
				includePhantomTypeParameters,
				`${sitePrefix}.${fieldName}`,
			),
		);

		return parseTS /* ts */ `new ${moveTupleName}({ name: \`${name}\`, fields: [${values.join(', ')}] })`;
	}

	async renderStruct(name: string) {
		if (!this.#includedTypes.has(name)) {
			return;
		}

		const struct = this.summary.structs[name];

		if (!struct) {
			throw new Error(
				`Struct ${name} not found in ${this.summary.id.address}::${this.summary.id.name}`,
			);
		}

		this.exports.push(name);

		const override = this.#declarationOverrideFor(name);
		if (override) {
			this.statements.push(
				...(await withComment(
					struct,
					parseTS /* ts */ `export const ${name} = ${this.#bcsOverrideImport(override)}`,
				)),
			);
			return;
		}

		const includePhantom = this.#includePhantomTypeParameters;
		const params = struct.type_parameters
			.map((param, i) => ({ param, originalIndex: i }))
			.filter(({ param }) => includePhantom || !param.phantom);

		const prefix = this.#getTypePrefix(name);
		const structName = prefix !== null ? `${prefix}::${name}` : `\${$moduleName}::${name}`;

		if (params.length === 0) {
			const hasPhantoms = struct.type_parameters.some((p) => p.phantom);
			const phantomPlaceholders = hasPhantoms
				? `<${struct.type_parameters.map((p, i) => `phantom ${p.name ?? `T${i}`}`).join(', ')}>`
				: '';
			this.statements.push(
				...parseTS /* ts */ `export const ${name} = ${
					struct.fields.positional_fields
						? await this.#renderFieldsAsTuple(
								`${structName}${phantomPlaceholders}`,
								struct.fields,
								struct.type_parameters,
								includePhantom,
								this.#sitePath(name),
							)
						: await this.#renderFieldsAsStruct(
								`${structName}${phantomPlaceholders}`,
								struct.fields,
								struct.type_parameters,
								includePhantom,
								this.#sitePath(name),
							)
				}`,
			);
		} else {
			const bcsTypeName = this.#getImportName('BcsType');

			const typeParams = `...typeParameters: [${params.map(({ param, originalIndex }) => param.name ?? `T${originalIndex}`).join(', ')}]`;
			const typeGenerics = `${params.map(({ param, originalIndex }) => `${param.name ?? `T${originalIndex}`} extends ${bcsTypeName}<any>`).join(', ')}`;

			let filteredIndex = 0;
			const nameGenerics = struct.type_parameters
				.map((param, i) => {
					if (!includePhantom && param.phantom) {
						return `phantom ${param.name ?? `T${i}`}`;
					}
					const idx = filteredIndex++;
					const paramName = param.name ?? `T${idx}`;
					return `\${typeParameters[${idx}].name as ${paramName}['name']}`;
				})
				.join(', ');

			this.statements.push(
				...(await withComment(
					struct,
					parseTS /* ts */ `export function ${name}<${typeGenerics}>(${typeParams}) {
						return ${
							struct.fields.positional_fields
								? await this.#renderFieldsAsTuple(
										`${structName}<${nameGenerics}>`,
										struct.fields,
										struct.type_parameters,
										includePhantom,
										this.#sitePath(name),
									)
								: await this.#renderFieldsAsStruct(
										`${structName}<${nameGenerics}>`,
										struct.fields,
										struct.type_parameters,
										includePhantom,
										this.#sitePath(name),
									)
						}
					}`,
				)),
			);
		}
	}

	async renderEnum(name: string) {
		if (!this.#includedTypes.has(name)) {
			return;
		}

		const enumDef = this.summary.enums[name];

		if (!enumDef) {
			throw new Error(
				`Enum ${name} not found in ${this.summary.id.address}::${this.summary.id.name}`,
			);
		}

		const includePhantom = this.#includePhantomTypeParameters;
		this.exports.push(name);

		const override = this.#declarationOverrideFor(name);
		if (override) {
			this.statements.push(
				...(await withComment(
					enumDef,
					parseTS /* ts */ `export const ${name} = ${this.#bcsOverrideImport(override)}`,
				)),
			);
			return;
		}

		const moveEnumName = this.#getImportName('MoveEnum');

		const prefix = this.#getTypePrefix(name);
		const enumName = prefix !== null ? `${prefix}::${name}` : `\${$moduleName}::${name}`;

		const variantsObject = await mapToObject({
			items: Object.entries(enumDef.variants),
			getComment: ([_name, variant]) => variant.doc,
			mapper: async ([variantName, variant]) => [
				variantName,
				Object.keys(variant.fields.fields).length === 0
					? 'null'
					: isPositional(variant.fields)
						? Object.keys(variant.fields.fields).length === 1
							? this.#renderFieldBcs(
									Object.values(variant.fields.fields)[0],
									enumDef.type_parameters,
									includePhantom,
									this.#sitePath(name, variantName, Object.keys(variant.fields.fields)[0]),
								)
							: await this.#renderFieldsAsTuple(
									`${name}.${variantName}`,
									variant.fields,
									enumDef.type_parameters,
									includePhantom,
									this.#sitePath(name, variantName),
								)
						: await this.#renderFieldsAsStruct(
								`${name}.${variantName}`,
								variant.fields,
								enumDef.type_parameters,
								includePhantom,
								this.#sitePath(name, variantName),
							),
			],
		});

		const params = enumDef.type_parameters
			.map((param, i) => ({ param, originalIndex: i }))
			.filter(({ param }) => includePhantom || !param.phantom);

		if (params.length === 0) {
			const hasPhantoms = enumDef.type_parameters.some((p) => p.phantom);
			const phantomPlaceholders = hasPhantoms
				? `<${enumDef.type_parameters.map((p, i) => `phantom ${p.name ?? `T${i}`}`).join(', ')}>`
				: '';
			this.statements.push(
				...(await withComment(
					enumDef,
					parseTS /* ts */ `export const ${name} = new ${moveEnumName}({ name: \`${enumName}${phantomPlaceholders}\`, fields: ${variantsObject} })`,
				)),
			);
		} else {
			const bcsTypeName = this.#getImportName('BcsType');

			const typeParams = `...typeParameters: [${params.map(({ param, originalIndex }) => param.name ?? `T${originalIndex}`).join(', ')}]`;
			const typeGenerics = `${params.map(({ param, originalIndex }) => `${param.name ?? `T${originalIndex}`} extends ${bcsTypeName}<any>`).join(', ')}`;

			let filteredIndex = 0;
			const nameGenerics = enumDef.type_parameters
				.map((param, i) => {
					if (!includePhantom && param.phantom) {
						return `phantom ${param.name ?? `T${i}`}`;
					}
					const idx = filteredIndex++;
					const paramName = param.name ?? `T${idx}`;
					return `\${typeParameters[${idx}].name as ${paramName}['name']}`;
				})
				.join(', ');

			this.statements.push(
				...(await withComment(
					enumDef,
					parseTS /* ts */ `
					export function ${name}<${typeGenerics}>(${typeParams}) {
						return new ${moveEnumName}({ name: \`${enumName}<${nameGenerics}>\`, fields: ${variantsObject} })
					}`,
				)),
			);
		}
	}

	async renderFunctions() {
		const names = [];

		if (!this.hasFunctions()) {
			return;
		}

		this.collectConfigMatches();

		const transactionTypeName = this.#getImportName('Transaction');

		for (const [name, func] of Object.entries(this.summary.functions)) {
			if (func.macro_ || !this.#includedFunctions.has(name)) {
				continue;
			}

			const parameters = func.parameters.filter((param) => !this.isContextReference(param.type_));
			const hasAllParameterNames =
				parameters.length > 0 &&
				parameters.every(
					(param, i) => param.name && parameters.findIndex((p) => p.name === param.name) === i,
				);
			const fnName = getSafeName(camelCase(name));
			const requiredParameters = parameters.filter(
				(param) =>
					!isWellKnownObjectParameter(param.type_, (address) => this.#resolveAddress(address)),
			);

			// Parameters (by index into `requiredParameters`) resolved from the runtime config
			// object instead of being required arguments. Matches were computed by the
			// `collectConfigMatches` pre-pass; the package-wide key sets default to this module's
			// own when no orchestrator provided a union.
			const configMatches =
				this.#configMatches!.get(name) ??
				new Map<number, TypeConfigArgument | FunctionConfigArgument>();
			const resolverRequiredKeys = this.#packageResolverRequiredKeys ?? this.resolverRequiredKeys;
			const stringlessConfigKeys = this.#packageStringlessConfigKeys ?? this.stringlessConfigKeys;
			const hasConfigMatches = configMatches.size > 0;

			const normalizeName =
				parameters.length > 0 ? this.#getImportName('normalizeMoveArguments') : null;

			names.push(fnName);

			const usedTypeParameters = new Set<number | string>();

			const renderedArgTypes = requiredParameters.map((param) => {
				const renderOptions = {
					format: 'typescriptArg' as const,
					summary: this.summary,
					typeParameters: func.type_parameters,
					includePhantomTypeParameters: false,
					registry: this.registry,
					onTypeParameter: (typeParameter: number | string) =>
						usedTypeParameters.add(typeParameter),
				};

				return isSupportedRawTransactionInput(param.type_, renderOptions)
					? renderTypeSignature(param.type_, renderOptions)
					: null;
			});

			const anyRawInput = renderedArgTypes.some((t) => t !== null);
			const anyTransactionOnly = renderedArgTypes.some((t) => t === null);

			const rawTxArgName = anyRawInput ? this.#getImportName('RawTransactionArgument') : null;
			const transactionArgName = anyTransactionOnly
				? this.#getImportName('TransactionArgument')
				: null;

			const wrap = (type: string | null): string =>
				type === null ? transactionArgName! : `${rawTxArgName}<${type}>`;

			// Interface fields: config-matched parameters become optional properties.
			const argumentFields = renderedArgTypes
				.map((type, i) =>
					requiredParameters[i].name
						? `${camelCase(requiredParameters[i].name)}${configMatches.has(i) ? '?' : ''}: ${wrap(type)}`
						: wrap(type),
				)
				.join(',\n');

			// Tuple items: a config-matched suffix becomes genuinely optional tuple elements.
			// Optional elements can't precede required ones, so matched positions followed by a
			// required one accept an explicit `undefined` instead.
			const lastUnmatchedIndex = renderedArgTypes.reduce(
				(last, _, i) => (configMatches.has(i) ? last : i),
				-1,
			);
			const argumentTupleItems = renderedArgTypes
				.map((type, i) => {
					const paramName = requiredParameters[i].name;
					if (configMatches.has(i) && i > lastUnmatchedIndex) {
						return paramName ? `${camelCase(paramName)}?: ${wrap(type)}` : `${wrap(type)}?`;
					}
					const itemType = configMatches.has(i) ? `${wrap(type)} | undefined` : wrap(type);
					return paramName ? `${camelCase(paramName)}: ${itemType}` : itemType;
				})
				.join(',\n');

			const bcsTypeName = usedTypeParameters.size > 0 ? this.#getImportName('BcsType') : null;

			const filteredTypeParameters = func.type_parameters
				.map((param, i) => ({ param, originalIndex: i }))
				.filter(
					({ param, originalIndex }) =>
						usedTypeParameters.has(originalIndex) ||
						(param.name && usedTypeParameters.has(param.name)),
				);

			const genericTypes =
				filteredTypeParameters.length > 0
					? `<${filteredTypeParameters.map(({ param, originalIndex }) => `${param.name ?? `T${originalIndex}`} extends ${bcsTypeName}<any>`).join(', ')}>`
					: '';
			const genericTypeArgs =
				filteredTypeParameters.length > 0
					? `<${filteredTypeParameters.map(({ param, originalIndex }) => `${param.name ?? `T${originalIndex}`}`).join(', ')}>`
					: '';

			const argumentsInterface = this.getUnusedName(
				`${capitalize(fnName.replace(/^_/, ''))}Arguments`,
			);
			if (hasAllParameterNames) {
				this.statements.push(
					...parseTS /* ts */ `export interface ${argumentsInterface}${genericTypes} {
						${argumentFields}
					}`,
				);
			}

			const optionsInterface = this.getUnusedName(`${capitalize(fnName.replace(/^_/, ''))}Options`);
			const packageIsRequired = !this.#mvrNameOrAddress;
			// The package-address config key only applies when a generated default exists —
			// otherwise `package` stays required and always takes precedence.
			const packageConfigKey = packageIsRequired ? undefined : this.#packageConfigKey;
			const requiresOptions =
				packageIsRequired || requiredParameters.length > 0 || func.type_parameters.length > 0;

			// The minimal structural config slice for this function: only the keys whose matchers
			// hit its parameters, plus this package's own package key if declared.
			// A key must be a resolver function when it can bind more than one distinct type (or a
			// generic), anywhere in the package — the slices of every function using a key must
			// agree with each other and with the generated package config interface, so one shared
			// config object satisfies them all. Keys bound to a parameter that can't be supplied as
			// an object id drop the plain-string form.
			const resolverKeys = new Set<string>();
			const configSliceFields: string[] = [];
			const seenConfigKeys = new Set<string>();
			for (const match of configMatches.values()) {
				if (seenConfigKeys.has(match.key)) continue;
				seenConfigKeys.add(match.key);
				const boundTypes = new Set(
					this.#configArguments.flatMap((entry) =>
						entry.kind !== 'package' && entry.key === match.key ? [entry.boundType] : [],
					),
				);
				if (boundTypes.size > 1 || boundTypes.has(null) || resolverRequiredKeys.has(match.key)) {
					resolverKeys.add(match.key);
				}
				// Resolved lazily: naming an import adds it, and the resolver return type is only
				// emitted for resolver keys.
				const valueType = () =>
					stringlessConfigKeys.has(match.key)
						? this.#getImportName('TransactionObjectArgument')
						: `string | ${this.#getImportName('TransactionObjectArgument')}`;
				configSliceFields.push(
					resolverKeys.has(match.key)
						? `${match.key}: (ctx: ${this.#getImportName('ConfigResolverContext')}) => ${valueType()}`
						: stringlessConfigKeys.has(match.key)
							? `${match.key}: ${this.#getImportName('ConfigObjectValue')}`
							: `${match.key}: ${this.#getImportName('ConfigValue')}`,
				);
			}
			if (packageConfigKey) {
				configSliceFields.push(`${packageConfigKey}?: string`);
			}

			const argumentsOptional = requiredParameters.every((_, i) => configMatches.has(i));

			this.statements.push(
				...parseTS /* ts */ `export interface ${optionsInterface}${genericTypes} {
					package${packageIsRequired ? ': string' : '?: string'}
					arguments${argumentsOptional ? '?' : ''}: ${
						hasAllParameterNames
							? hasConfigMatches
								? `${argumentsInterface}${genericTypeArgs}`
								: `${argumentsInterface}${genericTypeArgs} | [${argumentTupleItems}]`
							: `[${argumentTupleItems}]`
					},
					${
						configSliceFields.length > 0
							? `config?: {
								${configSliceFields.join(',\n')}
							},`
							: ''
					}
					${
						func.type_parameters.length
							? `typeArguments: [${func.type_parameters.map(() => 'string').join(', ')}]`
							: ''
					}
			}`,
			);

			// Config-matched positions resolve inline: an explicitly passed argument wins, then the
			// config value (resolver keys are invoked with their call-site context).
			const configExprFor = (
				i: number,
				match: typeof configMatches extends Map<number, infer V> ? V : never,
			) => {
				if (!resolverKeys.has(match.key)) {
					return `options.config?.${match.key}`;
				}
				const param = requiredParameters[i];
				let paramType = param.type_;
				while (typeof paramType !== 'string' && 'Reference' in paramType) {
					paramType = paramType.Reference[1];
				}
				const resolverTypes =
					typeof paramType !== 'string' && 'Datatype' in paramType
						? paramType.Datatype.type_arguments.map((arg) => arg.argument)
						: [paramType];
				const ctxTags = resolverTypes.map((type) => {
					const tag = renderResolverTypeTag(type, {
						summary: this.summary,
						typeParameters: func.type_parameters,
						registry: this.registry,
						getDatatypeTagAddress: (datatype) => this.#getResolverTagAddress(datatype),
					});
					return tag.includes('${') ? `\`${tag}\`` : `'${tag}'`;
				});
				const ctx = `{ typeArguments: [${ctxTags.join(', ')}], packageAddress, moduleName: '${this.summary.id.name}', functionName: '${name}'${param.name ? `, parameterName: ${JSON.stringify(param.name)}` : ''}, parameterIndex: ${i} }`;
				return `options.config?.${match.key}?.(${ctx})`;
			};

			let argumentsExpr = `options.arguments${requiredParameters.length === 0 ? ' ?? []' : ''}`;
			if (hasConfigMatches) {
				if (hasAllParameterNames) {
					const overrides = [...configMatches.entries()]
						.map(
							([i, match]) =>
								`${camelCase(requiredParameters[i].name!)}: options.arguments?.${camelCase(requiredParameters[i].name!)} ?? ${configExprFor(i, match)}`,
						)
						.join(',\n');
					argumentsExpr = `{\n...options.arguments,\n${overrides}\n}`;
				} else {
					const elements = requiredParameters
						.map((_, i) => {
							const match = configMatches.get(i);
							return match
								? `options.arguments${argumentsOptional ? '?.' : ''}[${i}] ?? ${configExprFor(i, match)}`
								: `options.arguments${argumentsOptional ? '?.' : ''}[${i}]`;
						})
						.join(',\n');
					argumentsExpr = `[\n${elements}\n]`;
				}
			}

			const packageAddressExpr = `options.package${
				packageConfigKey ? ` ?? options.config?.${packageConfigKey}` : ''
			}${packageIsRequired ? '' : ` ?? '${this.#mvrNameOrAddress}'`}`;

			this.statements.push(
				...(await withComment(
					func,
					parseTS /* ts */ `export function ${fnName}${genericTypes}(options: ${optionsInterface}${genericTypeArgs}${requiresOptions ? '' : ' = {}'}) {
					const packageAddress = ${packageAddressExpr};
					${
						parameters.length > 0
							? `const argumentsTypes = [
						${parameters
							.map((param) =>
								renderTypeSignature(param.type_, {
									format: 'typeTag',
									summary: this.summary,
									typeParameters: func.type_parameters,
									includePhantomTypeParameters: false,
									registry: this.registry,
								}),
							)
							.map((tag) =>
								tag === 'null' ? 'null' : tag.includes('{') ? `\`${tag}\`` : `'${tag}'`,
							)
							.join(',\n')}
					] satisfies (string | null)[]\n`
							: ''
					}${hasAllParameterNames ? `const parameterNames = ${JSON.stringify(requiredParameters.map((param) => camelCase(param.name!)))}\n` : ''}
					return (tx: ${transactionTypeName}) => tx.moveCall({
						package: packageAddress,
						module: '${this.summary.id.name}',
						function: '${name}',
						${parameters.length > 0 ? `arguments: ${normalizeName}(${argumentsExpr}, argumentsTypes${hasAllParameterNames ? `, parameterNames` : ''}),` : ''}
						${func.type_parameters.length ? 'typeArguments: options.typeArguments' : ''}
					})
				}`,
				)),
			);
		}
	}

	isContextReference(type: Type): boolean {
		return isContextParameter(type, (address) => this.#resolveAddress(address));
	}
}

function isPositional(fields: Fields) {
	if (fields.positional_fields === true) {
		return true;
	}

	if (Object.keys(fields.fields).every((field, i) => field === `pos${i}`)) {
		return true;
	}

	return false;
}
