/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { type Transaction } from '../../../transactions/index.js';
import { normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
export interface EnableOptions {
	package?: string;
	arguments: [RawTransactionArgument<string>];
}
export function enable(options: EnableOptions) {
	const packageAddress =
		options.package ?? '0x0000000000000000000000000000000000000000000000000000000000000002';
	const argumentsTypes = [null] satisfies (string | null)[];
	return (tx: Transaction) =>
		tx.moveCall({
			package: packageAddress,
			module: 'address_alias',
			function: 'enable',
			arguments: normalizeMoveArguments(options.arguments, argumentsTypes),
		});
}
export interface AddOptions {
	package?: string;
	arguments: [RawTransactionArgument<string>, RawTransactionArgument<string>];
}
export function add(options: AddOptions) {
	const packageAddress =
		options.package ?? '0x0000000000000000000000000000000000000000000000000000000000000002';
	const argumentsTypes = [null, 'address'] satisfies (string | null)[];
	return (tx: Transaction) =>
		tx.moveCall({
			package: packageAddress,
			module: 'address_alias',
			function: 'add',
			arguments: normalizeMoveArguments(options.arguments, argumentsTypes),
		});
}
export interface RemoveOptions {
	package?: string;
	arguments: [RawTransactionArgument<string>, RawTransactionArgument<string>];
}
export function remove(options: RemoveOptions) {
	const packageAddress =
		options.package ?? '0x0000000000000000000000000000000000000000000000000000000000000002';
	const argumentsTypes = [null, 'address'] satisfies (string | null)[];
	return (tx: Transaction) =>
		tx.moveCall({
			package: packageAddress,
			module: 'address_alias',
			function: 'remove',
			arguments: normalizeMoveArguments(options.arguments, argumentsTypes),
		});
}
