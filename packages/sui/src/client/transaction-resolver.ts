// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { fromBase64, toBase64 } from '@mysten/bcs';

import type { bcs } from '../bcs/index.js';
import type { SharedObjectAccess } from '../bcs/types.js';
import {
	assertAllowedProposersNotEmpty,
	assertAllowedProposersStrictlyIncreasing,
} from '../bcs/bcs.js';
import { TransactionDataBuilder } from '../transactions/TransactionData.js';
import type {
	CallArg,
	Command as BcsCommand,
	TransactionData,
} from '../transactions/data/internal.js';
import type { SuiClientTypes } from './types.js';
import type { Transaction as GrpcTransaction } from '../grpc/proto/sui/rpc/v2/transaction.js';
import {
	Transaction as GrpcTransactionType,
	TransactionExpiration_TransactionExpirationKind,
} from '../grpc/proto/sui/rpc/v2/transaction.js';
import type { ObjectReference } from '../grpc/proto/sui/rpc/v2/object_reference.js';
import type { Owner } from '../grpc/proto/sui/rpc/v2/owner.js';
import { Owner_OwnerKind } from '../grpc/proto/sui/rpc/v2/owner.js';
import type { FundsWithdrawal, Input } from '../grpc/proto/sui/rpc/v2/input.js';
import {
	FundsWithdrawal_Source,
	Input_InputKind,
	Input_Mutability,
} from '../grpc/proto/sui/rpc/v2/input.js';
import type { Command } from '../grpc/proto/sui/rpc/v2/transaction.js';
import type { Argument } from '../grpc/proto/sui/rpc/v2/argument.js';
import { Argument_ArgumentKind } from '../grpc/proto/sui/rpc/v2/argument.js';
import { Transaction } from '../transactions/Transaction.js';

// Expiration timestamps are whole Unix seconds; the gRPC Timestamp carries no nanos.
function secondsToGrpcTimestamp(value: string | number) {
	return { seconds: BigInt(value), nanos: 0 };
}

function grpcTimestampToSeconds(timestamp: { seconds: bigint; nanos: number }) {
	return timestamp.seconds.toString();
}

export function grpcTimestampToMilliseconds(timestamp: { seconds: bigint; nanos: number }) {
	return (timestamp.seconds * 1000n + BigInt(Math.floor(timestamp.nanos / 1_000_000))).toString();
}

/**
 * Converts CallArg (TypeScript internal format) to gRPC Input format
 */
function callArgToGrpcInput(arg: CallArg): Input {
	switch (arg.$kind) {
		case 'Pure':
			// Pure.bytes is a base64-encoded string that needs to be decoded
			return {
				kind: Input_InputKind.PURE,
				pure: fromBase64(arg.Pure.bytes),
			};

		case 'Object':
			if (arg.Object.$kind === 'ImmOrOwnedObject') {
				return {
					kind: Input_InputKind.IMMUTABLE_OR_OWNED,
					objectId: arg.Object.ImmOrOwnedObject.objectId,
					version: BigInt(arg.Object.ImmOrOwnedObject.version),
					digest: arg.Object.ImmOrOwnedObject.digest,
				};
			} else if (arg.Object.$kind === 'SharedObject') {
				return {
					kind: Input_InputKind.SHARED,
					objectId: arg.Object.SharedObject.objectId,
					version: BigInt(arg.Object.SharedObject.initialSharedVersion),
					mutable: arg.Object.SharedObject.mutable,
					...(arg.Object.SharedObject.mutability === 'NonExclusiveWrite'
						? { mutability: Input_Mutability.NON_EXCLUSIVE_WRITE }
						: {}),
				};
			} else if (arg.Object.$kind === 'Receiving') {
				return {
					kind: Input_InputKind.RECEIVING,
					objectId: arg.Object.Receiving.objectId,
					version: BigInt(arg.Object.Receiving.version),
					digest: arg.Object.Receiving.digest,
				};
			}
			throw new Error(`Unknown Object kind: ${JSON.stringify(arg.Object)}`);

		case 'UnresolvedObject':
			const unresolved = arg.UnresolvedObject;
			return {
				objectId: unresolved.objectId,
				version: unresolved.version
					? BigInt(unresolved.version)
					: unresolved.initialSharedVersion
						? BigInt(unresolved.initialSharedVersion)
						: undefined,
				digest: unresolved.digest ?? undefined,
				mutable: unresolved.mutable ?? undefined,
			};

		case 'UnresolvedPure':
			throw new Error('Invalid input: untyped pure values are not supported');

		case 'FundsWithdrawal': {
			const withdrawal = arg.FundsWithdrawal;
			return {
				kind: Input_InputKind.FUNDS_WITHDRAWAL,
				fundsWithdrawal: {
					amount:
						withdrawal.reservation.$kind === 'MaxAmountU64'
							? BigInt(withdrawal.reservation.MaxAmountU64)
							: undefined,
					coinType: withdrawal.typeArg.$kind === 'Balance' ? withdrawal.typeArg.Balance : undefined,
					...tsWithdrawFromToGrpc(withdrawal.withdrawFrom),
				},
			};
		}

		default:
			throw new Error(`Unknown CallArg kind: ${JSON.stringify(arg)}`);
	}
}

function tsWithdrawFromToGrpc(
	withdrawFrom: Extract<CallArg, { FundsWithdrawal: unknown }>['FundsWithdrawal']['withdrawFrom'],
): Pick<FundsWithdrawal, 'source' | 'funder' | 'allowance' | 'seizedFrom' | 'seizeAuth'> {
	switch (withdrawFrom.$kind) {
		case 'Sender':
			return { source: FundsWithdrawal_Source.SENDER };
		case 'Sponsor':
			return { source: FundsWithdrawal_Source.SPONSOR };
		case 'SenderAllowance':
			return {
				source: FundsWithdrawal_Source.SENDER_ALLOWANCE,
				funder: withdrawFrom.SenderAllowance.funder,
				allowance: withdrawFrom.SenderAllowance.allowance,
			};
		case 'FrozenAddress':
			return {
				source: FundsWithdrawal_Source.FROZEN_ADDRESS,
				seizedFrom: withdrawFrom.FrozenAddress.seizedFrom,
				seizeAuth: withdrawFrom.FrozenAddress.seizeAuth,
			};
		default:
			throw new Error(`Unknown WithdrawFrom kind: ${JSON.stringify(withdrawFrom)}`);
	}
}

function grpcWithdrawFromToTs(
	withdrawal: FundsWithdrawal | undefined,
): Extract<CallArg, { FundsWithdrawal: unknown }>['FundsWithdrawal']['withdrawFrom'] {
	switch (withdrawal?.source) {
		case FundsWithdrawal_Source.SPONSOR:
			return { $kind: 'Sponsor', Sponsor: true };
		case FundsWithdrawal_Source.SENDER_ALLOWANCE:
			if (!withdrawal.funder || !withdrawal.allowance) {
				throw new Error(
					`SENDER_ALLOWANCE withdrawal is missing funder or allowance: ${JSON.stringify(withdrawal)}`,
				);
			}
			return {
				$kind: 'SenderAllowance',
				SenderAllowance: { funder: withdrawal.funder, allowance: withdrawal.allowance },
			};
		case FundsWithdrawal_Source.FROZEN_ADDRESS:
			if (!withdrawal.seizedFrom || !withdrawal.seizeAuth) {
				throw new Error('FROZEN_ADDRESS withdrawal is missing seizedFrom or seizeAuth');
			}
			return {
				$kind: 'FrozenAddress',
				FrozenAddress: { seizedFrom: withdrawal.seizedFrom, seizeAuth: withdrawal.seizeAuth },
			};
		case FundsWithdrawal_Source.SENDER:
			return { $kind: 'Sender', Sender: true };
		default:
			throw new Error(`Unknown withdrawal source: ${withdrawal?.source}`);
	}
}

/**
 * Converts a TypeScript Argument to gRPC Argument
 */
function tsArgumentToGrpcArgument(arg: typeof bcs.Argument.$inferInput): Argument {
	if ('GasCoin' in arg) {
		return { kind: Argument_ArgumentKind.GAS };
	} else if ('Input' in arg) {
		return { kind: Argument_ArgumentKind.INPUT, input: arg.Input };
	} else if ('Result' in arg) {
		return { kind: Argument_ArgumentKind.RESULT, result: arg.Result };
	} else if ('NestedResult' in arg) {
		return {
			kind: Argument_ArgumentKind.RESULT,
			result: arg.NestedResult[0],
			subresult: arg.NestedResult[1],
		};
	}
	throw new Error(`Unknown Argument: ${JSON.stringify(arg)}`);
}

/**
 * Converts TypeScript Command to gRPC Command
 */
function tsCommandToGrpcCommand(cmd: BcsCommand): Command {
	switch (cmd.$kind) {
		case 'MoveCall':
			return {
				command: {
					oneofKind: 'moveCall',
					moveCall: {
						package: cmd.MoveCall.package,
						module: cmd.MoveCall.module,
						function: cmd.MoveCall.function,
						typeArguments: cmd.MoveCall.typeArguments,
						arguments: cmd.MoveCall.arguments.map(tsArgumentToGrpcArgument),
					},
				},
			};

		case 'TransferObjects':
			return {
				command: {
					oneofKind: 'transferObjects',
					transferObjects: {
						objects: cmd.TransferObjects.objects.map(tsArgumentToGrpcArgument),
						address: tsArgumentToGrpcArgument(cmd.TransferObjects.address),
					},
				},
			};

		case 'SplitCoins':
			return {
				command: {
					oneofKind: 'splitCoins',
					splitCoins: {
						coin: tsArgumentToGrpcArgument(cmd.SplitCoins.coin),
						amounts: cmd.SplitCoins.amounts.map(tsArgumentToGrpcArgument),
					},
				},
			};

		case 'MergeCoins':
			return {
				command: {
					oneofKind: 'mergeCoins',
					mergeCoins: {
						coin: tsArgumentToGrpcArgument(cmd.MergeCoins.destination),
						coinsToMerge: cmd.MergeCoins.sources.map(tsArgumentToGrpcArgument),
					},
				},
			};

		case 'Publish':
			return {
				command: {
					oneofKind: 'publish',
					publish: {
						// modules are base64-encoded strings in internal format
						modules: cmd.Publish.modules.map((m) => fromBase64(m)),
						dependencies: cmd.Publish.dependencies,
					},
				},
			};

		case 'MakeMoveVec':
			return {
				command: {
					oneofKind: 'makeMoveVector',
					makeMoveVector: {
						elementType: cmd.MakeMoveVec.type ?? undefined,
						elements: cmd.MakeMoveVec.elements.map(tsArgumentToGrpcArgument),
					},
				},
			};

		case 'Upgrade':
			return {
				command: {
					oneofKind: 'upgrade',
					upgrade: {
						// modules are base64-encoded strings in internal format
						modules: cmd.Upgrade.modules.map((m) => fromBase64(m)),
						dependencies: cmd.Upgrade.dependencies,
						package: cmd.Upgrade.package,
						ticket: tsArgumentToGrpcArgument(cmd.Upgrade.ticket),
					},
				},
			};

		default:
			throw new Error(`Unknown Command kind: ${JSON.stringify(cmd)}`);
	}
}

export function transactionDataToGrpcTransaction(data: TransactionData): GrpcTransaction {
	const grpcInputs = data.inputs.map(callArgToGrpcInput);

	const grpcCommands = data.commands.map(tsCommandToGrpcCommand);

	const transaction: GrpcTransaction = {
		version: 1,
		kind: {
			data: {
				oneofKind: 'programmableTransaction',
				programmableTransaction: {
					inputs: grpcInputs,
					commands: grpcCommands,
				},
			},
		},
	};

	if (data.sender) {
		transaction.sender = data.sender;
	}

	const gasOwner = data.gasData.owner ?? data.sender;

	transaction.gasPayment = {
		objects: data.gasData.payment
			? data.gasData.payment.map((ref) => ({
					objectId: ref.objectId,
					version: BigInt(ref.version),
					digest: ref.digest,
				}))
			: [],
		price: data.gasData.price ? BigInt(data.gasData.price) : undefined,
		budget: data.gasData.budget ? BigInt(data.gasData.budget) : undefined,
	};

	if (gasOwner) {
		transaction.gasPayment.owner = gasOwner;
	}

	if (data.expiration) {
		if ('None' in data.expiration) {
			transaction.expiration = {
				kind: TransactionExpiration_TransactionExpirationKind.NONE,
			};
		} else if (data.expiration.$kind === 'Epoch') {
			transaction.expiration = {
				kind: TransactionExpiration_TransactionExpirationKind.EPOCH,
				epoch: BigInt(data.expiration.Epoch),
			};
		} else if (data.expiration.$kind === 'ValidDuring' || data.expiration.$kind === 'Validity') {
			const validity =
				data.expiration.$kind === 'ValidDuring'
					? data.expiration.ValidDuring
					: data.expiration.Validity;
			const allowedProposers =
				data.expiration.$kind === 'Validity' ? data.expiration.Validity.allowedProposers : null;
			transaction.expiration = {
				kind:
					data.expiration.$kind === 'ValidDuring'
						? TransactionExpiration_TransactionExpirationKind.VALID_DURING
						: TransactionExpiration_TransactionExpirationKind.VALIDITY,
				minEpoch: validity.minEpoch != null ? BigInt(validity.minEpoch) : undefined,
				epoch: validity.maxEpoch != null ? BigInt(validity.maxEpoch) : undefined,
				minTimestamp:
					validity.minTimestamp != null ? secondsToGrpcTimestamp(validity.minTimestamp) : undefined,
				maxTimestamp:
					validity.maxTimestamp != null ? secondsToGrpcTimestamp(validity.maxTimestamp) : undefined,
				chain: validity.chain,
				nonce: validity.nonce,
				allowedProposers: allowedProposers
					? {
							epoch: BigInt(allowedProposers.epoch),
							proposers: assertAllowedProposersStrictlyIncreasing(allowedProposers.proposers),
						}
					: undefined,
			};
		}
	}

	return transaction;
}

export function applyGrpcResolvedTransaction(
	transactionData: TransactionDataBuilder,
	resolvedTransaction: GrpcTransaction,
	options?: { onlyTransactionKind?: boolean },
): void {
	const resolved = grpcTransactionToTransactionData(resolvedTransaction);

	if (options?.onlyTransactionKind) {
		transactionData.applyResolvedData({
			...resolved,
			sender: null,
			gasData: {
				budget: null,
				owner: null,
				payment: null,
				price: null,
			},
			expiration: null,
		});
	} else {
		transactionData.applyResolvedData(resolved);
	}
}

/**
 * Converts an array of ObjectReferences from gRPC format to TypeScript SuiObjectRef format
 */
export function grpcObjectReferencesToBcs(refs: ObjectReference[]): {
	objectId: string;
	version: string;
	digest: string;
}[] {
	return refs.map((ref) => ({
		objectId: ref.objectId!,
		version: ref.version?.toString()!,
		digest: ref.digest!,
	}));
}

export function transactionToGrpcTransaction(transaction: Transaction) {
	const snapshot = transaction.getData();

	if (!snapshot.sender) {
		snapshot.sender = '0x0000000000000000000000000000000000000000000000000000000000000000';
	}

	return transactionDataToGrpcTransaction(snapshot);
}

export function transactionToGrpcJson(transaction: Transaction): unknown {
	const grpcTransaction = transactionToGrpcTransaction(transaction);
	return GrpcTransactionType.toJson(grpcTransaction);
}

function grpcSharedObjectAccess(input: Input): SharedObjectAccess {
	switch (input.mutability) {
		case Input_Mutability.IMMUTABLE:
			return { mutable: false };
		case Input_Mutability.MUTABLE:
			return { mutable: true };
		case Input_Mutability.NON_EXCLUSIVE_WRITE:
			return { mutable: false, mutability: 'NonExclusiveWrite' };
		default:
			throw new Error(`Unknown shared object mutability: ${input.mutability}`);
	}
}

export function grpcInputToCallArg(input: Input): CallArg {
	switch (input.kind) {
		case Input_InputKind.PURE:
			return {
				$kind: 'Pure',
				Pure: { bytes: toBase64(input.pure!) },
			};

		case Input_InputKind.IMMUTABLE_OR_OWNED:
			return {
				$kind: 'Object',
				Object: {
					$kind: 'ImmOrOwnedObject',
					ImmOrOwnedObject: {
						objectId: input.objectId!,
						version: input.version!.toString(),
						digest: input.digest!,
					},
				},
			};

		case Input_InputKind.SHARED:
			return {
				$kind: 'Object',
				Object: {
					$kind: 'SharedObject',
					SharedObject: {
						objectId: input.objectId!,
						initialSharedVersion: input.version!.toString(),
						...grpcSharedObjectAccess(input),
					},
				},
			};

		case Input_InputKind.RECEIVING:
			return {
				$kind: 'Object',
				Object: {
					$kind: 'Receiving',
					Receiving: {
						objectId: input.objectId!,
						version: input.version!.toString(),
						digest: input.digest!,
					},
				},
			};

		case Input_InputKind.FUNDS_WITHDRAWAL:
			return {
				$kind: 'FundsWithdrawal',
				FundsWithdrawal: {
					reservation: {
						$kind: 'MaxAmountU64' as const,
						MaxAmountU64: input.fundsWithdrawal?.amount?.toString() ?? '0',
					},
					typeArg: {
						$kind: 'Balance' as const,
						Balance: input.fundsWithdrawal?.coinType ?? '0x2::sui::SUI',
					},
					withdrawFrom: grpcWithdrawFromToTs(input.fundsWithdrawal),
				},
			};

		default:
			throw new Error(`Unknown Input kind: ${JSON.stringify(input)}`);
	}
}

function grpcArgumentToTsArgument(
	arg: Argument,
):
	| { $kind: 'GasCoin'; GasCoin: true }
	| { $kind: 'Input'; Input: number }
	| { $kind: 'Result'; Result: number }
	| { $kind: 'NestedResult'; NestedResult: [number, number] } {
	switch (arg.kind) {
		case Argument_ArgumentKind.GAS:
			return { $kind: 'GasCoin', GasCoin: true };
		case Argument_ArgumentKind.INPUT:
			return { $kind: 'Input', Input: arg.input! };
		case Argument_ArgumentKind.RESULT:
			if (arg.subresult != null) {
				return { $kind: 'NestedResult', NestedResult: [arg.result!, arg.subresult] };
			}
			return { $kind: 'Result', Result: arg.result! };
		default:
			throw new Error(`Unknown Argument kind: ${JSON.stringify(arg)}`);
	}
}

export function grpcCommandToTsCommand(cmd: Command): BcsCommand {
	const command = cmd.command;
	if (!command) {
		throw new Error('Command is missing');
	}

	switch (command.oneofKind) {
		case 'moveCall':
			return {
				$kind: 'MoveCall',
				MoveCall: {
					package: command.moveCall.package!,
					module: command.moveCall.module!,
					function: command.moveCall.function!,
					typeArguments: command.moveCall.typeArguments ?? [],
					arguments: command.moveCall.arguments.map(grpcArgumentToTsArgument),
				},
			};

		case 'transferObjects':
			return {
				$kind: 'TransferObjects',
				TransferObjects: {
					objects: command.transferObjects.objects.map(grpcArgumentToTsArgument),
					address: grpcArgumentToTsArgument(command.transferObjects.address!),
				},
			};

		case 'splitCoins':
			return {
				$kind: 'SplitCoins',
				SplitCoins: {
					coin: grpcArgumentToTsArgument(command.splitCoins.coin!),
					amounts: command.splitCoins.amounts.map(grpcArgumentToTsArgument),
				},
			};

		case 'mergeCoins':
			return {
				$kind: 'MergeCoins',
				MergeCoins: {
					destination: grpcArgumentToTsArgument(command.mergeCoins.coin!),
					sources: command.mergeCoins.coinsToMerge.map(grpcArgumentToTsArgument),
				},
			};

		case 'publish':
			return {
				$kind: 'Publish',
				Publish: {
					modules: command.publish.modules.map((m) => toBase64(m)),
					dependencies: command.publish.dependencies ?? [],
				},
			};

		case 'makeMoveVector':
			return {
				$kind: 'MakeMoveVec',
				MakeMoveVec: {
					type: command.makeMoveVector.elementType ?? null,
					elements: command.makeMoveVector.elements.map(grpcArgumentToTsArgument),
				},
			};

		case 'upgrade':
			return {
				$kind: 'Upgrade',
				Upgrade: {
					modules: command.upgrade.modules.map((m) => toBase64(m)),
					dependencies: command.upgrade.dependencies ?? [],
					package: command.upgrade.package!,
					ticket: grpcArgumentToTsArgument(command.upgrade.ticket!),
				},
			};

		default:
			throw new Error(`Unknown Command kind: ${JSON.stringify(command)}`);
	}
}

export function grpcTransactionToTransactionData(grpcTx: GrpcTransaction): TransactionData {
	const programmableTx = grpcTx.kind?.data;
	if (programmableTx?.oneofKind !== 'programmableTransaction') {
		throw new Error('Only programmable transactions are supported');
	}

	return {
		...grpcTransactionHeader(grpcTx, { strict: true }),
		inputs: programmableTx.programmableTransaction.inputs.map(grpcInputToCallArg),
		commands: programmableTx.programmableTransaction.commands.map(grpcCommandToTsCommand),
	};
}

/**
 * Maps the sender, gas data and expiration of a gRPC transaction. With `strict: false`, an
 * expiration kind this SDK does not recognize maps to `null` instead of throwing.
 */
export function grpcTransactionHeader(
	grpcTx: GrpcTransaction,
	{ strict }: { strict: boolean },
): Omit<TransactionData, 'inputs' | 'commands'> {
	return {
		version: 2 as const,
		sender: grpcTx.sender ?? null,
		expiration: grpcExpirationToTransactionExpiration(grpcTx.expiration, strict),
		gasData: {
			budget: grpcTx.gasPayment?.budget?.toString() ?? null,
			owner: grpcTx.gasPayment?.owner ?? null,
			payment:
				grpcTx.gasPayment?.objects?.map((obj) => ({
					objectId: obj.objectId!,
					version: obj.version!.toString(),
					digest: obj.digest!,
				})) ?? null,
			price: grpcTx.gasPayment?.price?.toString() ?? null,
		},
	};
}

function grpcExpirationToTransactionExpiration(
	grpcExpiration: GrpcTransaction['expiration'],
	strict: boolean,
): TransactionData['expiration'] {
	if (!grpcExpiration) {
		return null;
	}

	switch (grpcExpiration.kind) {
		case TransactionExpiration_TransactionExpirationKind.NONE:
			return { $kind: 'None', None: true };
		case TransactionExpiration_TransactionExpirationKind.EPOCH:
			return { $kind: 'Epoch', Epoch: grpcExpiration.epoch!.toString() };
		case TransactionExpiration_TransactionExpirationKind.VALID_DURING:
			return {
				$kind: 'ValidDuring',
				ValidDuring: {
					minEpoch: grpcExpiration.minEpoch?.toString() ?? null,
					maxEpoch: grpcExpiration.epoch?.toString() ?? null,
					minTimestamp: grpcExpiration.minTimestamp
						? grpcTimestampToSeconds(grpcExpiration.minTimestamp)
						: null,
					maxTimestamp: grpcExpiration.maxTimestamp
						? grpcTimestampToSeconds(grpcExpiration.maxTimestamp)
						: null,
					chain: grpcExpiration.chain ?? '',
					nonce: grpcExpiration.nonce ?? 0,
				},
			};
		case TransactionExpiration_TransactionExpirationKind.VALIDITY:
			return {
				$kind: 'Validity',
				Validity: {
					minEpoch: grpcExpiration.minEpoch?.toString() ?? null,
					maxEpoch: grpcExpiration.epoch?.toString() ?? null,
					minTimestamp: grpcExpiration.minTimestamp
						? grpcTimestampToSeconds(grpcExpiration.minTimestamp)
						: null,
					maxTimestamp: grpcExpiration.maxTimestamp
						? grpcTimestampToSeconds(grpcExpiration.maxTimestamp)
						: null,
					chain: grpcExpiration.chain ?? '',
					nonce: grpcExpiration.nonce ?? 0,
					allowedProposers: grpcExpiration.allowedProposers
						? {
								epoch: grpcExpiration.allowedProposers.epoch?.toString() ?? '0',
								proposers: assertAllowedProposersNotEmpty(
									grpcExpiration.allowedProposers.proposers,
								),
							}
						: null,
				},
			};
		default:
			// Leaving `expiration` null here would drop a restriction the server did send, so only
			// reads (which never send the transaction back) tolerate kinds this SDK does not know.
			if (!strict) {
				return null;
			}
			throw new Error(`Unknown transaction expiration kind: ${grpcExpiration.kind}`);
	}
}

export function mapOwner(owner: Owner | null | undefined): SuiClientTypes.ObjectOwner | null {
	if (!owner) {
		return null;
	}
	if (owner.kind === Owner_OwnerKind.IMMUTABLE) {
		return {
			$kind: 'Immutable',
			Immutable: true,
		};
	}
	if (owner.kind === Owner_OwnerKind.ADDRESS) {
		return {
			AddressOwner: owner.address!,
			$kind: 'AddressOwner',
		};
	}
	if (owner.kind === Owner_OwnerKind.OBJECT) {
		return {
			$kind: 'ObjectOwner',
			ObjectOwner: owner.address!,
		};
	}

	if (owner.kind === Owner_OwnerKind.SHARED) {
		return {
			$kind: 'Shared',
			Shared: {
				initialSharedVersion: owner.version?.toString()!,
			},
		};
	}

	if (owner.kind === Owner_OwnerKind.CONSENSUS_ADDRESS) {
		return {
			$kind: 'ConsensusAddressOwner',
			ConsensusAddressOwner: {
				startVersion: owner.version?.toString()!,
				owner: owner.address!,
			},
		};
	}

	throw new Error(
		`Unknown owner kind ${JSON.stringify(owner, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))}`,
	);
}
