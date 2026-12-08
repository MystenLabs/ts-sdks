// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import type { ClientWithCoreApi } from '../client/core.js';
import { SuiClientError } from '../client/errors.js';
import type { Signer } from '../cryptography/keypair.js';
import type { PublicKey } from '../cryptography/publickey.js';
import { Transaction } from '../transactions/Transaction.js';
import { SUI_ADDRESS_ALIAS_STATE_OBJECT_ID } from '../utils/constants.js';
import { isValidSuiAddress, normalizeSuiAddress } from '../utils/sui-types.js';
import { parseSignature } from '../verify/verify.js';

/** `MAX_ALIASES` in `0x2::address_alias`. */
const MAX_ALIASES = 8;

/** An alias update that can't work, or a step that failed on chain. */
export class AddressAliasError extends SuiClientError {}

export interface UpdateAddressAliasesOptions {
	client: ClientWithCoreApi;
	/**
	 * Signs for the account now. Its `toSuiAddress()` is the account: pass the account's own key,
	 * or a current alias's signer from `forAddress(account)`.
	 */
	signer: Signer;
	/** Signers whose addresses become aliases of the account. */
	add?: Signer[];
	/**
	 * Addresses to take out of the account's alias set. One that isn't an alias (a mistyped address,
	 * or the wrong address form) is skipped, not an error, and `run()` doesn't report it: call
	 * `prepare()` and check `alreadyRemoved` before `run()`.
	 */
	remove?: string[];
}

export type AddressAliasStepName = 'enable' | 'add' | 'remove';

/** A transaction to run. `publicKey` is the key `signer` must sign it with. */
export type AddressAliasStep =
	| { step: 'enable'; signer: Signer; publicKey: PublicKey }
	| { step: 'add'; aliases: string[]; signer: Signer; publicKey: PublicKey }
	| { step: 'remove'; aliases: string[]; signer: Signer; publicKey: PublicKey };

export interface AddressAliasStepResult {
	step: AddressAliasStepName;
	digest: string;
}

export interface AddressAliasPlan {
	/** The transactions to run, in order. Empty when there's nothing left to do. */
	steps: AddressAliasStep[];
	/** Aliases that signers in `add` already have in the set, so aren't added again. */
	alreadyAdded: string[];
	/** Addresses in `remove` that aren't aliases, so aren't removed. */
	alreadyRemoved: string[];
}

export interface AddressAliasUpdate {
	/**
	 * Reads the account's alias set and plans what's left to do against it. Each signer in `add`
	 * that isn't an alias yet, and the first signer in `add` if it signs `remove`, first signs a
	 * personal message.
	 */
	prepare(options?: { signal?: AbortSignal }): Promise<AddressAliasPlan>;
	/** The `enable` transaction, signed by the current signer. */
	enable(): Transaction;
	/** The `add` transaction, signed by the current signer. */
	add(): Transaction;
	/** The `remove` transaction, signed by its step's `signer`. */
	remove(): Transaction;
	/**
	 * Signs, executes and waits for each step, yielding after each one. Before submitting, it checks
	 * that each signature was made with the key its signer reported. It uses the plan from the last
	 * `prepare()` if no step method or earlier `run()` has used it; otherwise it plans again from
	 * the chain, so calling it again finishes an update that stopped partway. Each executed step
	 * clears the stored plan, so the step methods need a new `prepare()` after that.
	 */
	run(options?: { signal?: AbortSignal }): AsyncGenerator<AddressAliasStepResult>;
}

function publicKeyOf(signer: Signer, role: string): PublicKey {
	try {
		return signer.getPublicKey();
	} catch (cause) {
		throw new AddressAliasError(`Can't read the public key of the ${role}`, { cause });
	}
}

/**
 * Throws unless `signature` was made with `expected`. A signer is identified by the key it signs
 * with, and a wallet's reported key isn't always the key it signs with.
 */
function checkSignedWith(signature: string, expected: PublicKey, role: string) {
	let signed: PublicKey;
	try {
		signed = parseSignature(signature).publicKey;
	} catch (cause) {
		throw new AddressAliasError(`Can't read the public key from the ${role}'s signature`, {
			cause,
		});
	}
	if (signed.toSuiPublicKey() !== expected.toSuiPublicKey()) {
		throw new AddressAliasError(
			`The ${role} signed with the key for ${signed.toSuiAddress()}, but reported the key for ${expected.toSuiAddress()}`,
		);
	}
}

/**
 * Adds the addresses of the signers in `add` to an account's alias set, then removes the addresses
 * in `remove`, over up to three transactions: `enable` (only when the account has no alias set
 * yet), `add` and `remove`. It skips what's already done: a signer in `add` whose address is
 * already an alias, and an address in `remove` that isn't one. Running it again after a partial
 * failure finishes the update, and after success does nothing.
 *
 * Every transaction is signed by a key that is still an alias after it executes. `enable` and
 * `add` are signed by `signer`, and `remove` by the first signer in `add`, or by `signer` when
 * `add` is empty. Signers are identified by their signing key, not `toSuiAddress()`.
 */
export function updateAddressAliases(options: UpdateAddressAliasesOptions): AddressAliasUpdate {
	const { client, signer } = options;
	const currentKey = publicKeyOf(signer, 'current signer');
	// The sender. `signer` may sign with an alias's key, so this isn't its signing address.
	const address = normalizeSuiAddress(signer.toSuiAddress());
	const newSigners = (options.add ?? []).map((s) => {
		const publicKey = publicKeyOf(s, 'signer to add');
		return { signer: s, publicKey, alias: publicKey.toSuiAddress() };
	});
	const toRemove = (options.remove ?? []).map((a) => {
		const normalized = normalizeSuiAddress(a);
		if (!a || !isValidSuiAddress(normalized)) {
			throw new AddressAliasError(`Invalid address in \`remove\`: ${a}`);
		}
		return normalized;
	});

	if (newSigners.length === 0 && toRemove.length === 0) {
		throw new AddressAliasError('Pass at least one signer in `add` or address in `remove`');
	}
	const duplicate = toRemove.find((a, i) => toRemove.indexOf(a) !== i);
	if (duplicate) throw new AddressAliasError(`${duplicate} is in \`remove\` more than once`);
	// Compared by key, not address: a zkLogin key has two address forms.
	const seen = new Set<string>();
	for (const { alias, publicKey } of newSigners) {
		const key = publicKey.toSuiPublicKey();
		if (seen.has(key)) throw new AddressAliasError(`${alias} is in \`add\` more than once`);
		if (toRemove.some((a) => publicKey.verifyAddress(a))) {
			throw new AddressAliasError(`${alias} is in both \`add\` and \`remove\``);
		}
		seen.add(key);
	}
	// Every transaction is signed by a key that is still an alias after it executes. The first new
	// signer signs `remove` (and isn't in `remove`, checked above); without one, the current signer
	// does, so it can't remove itself. `verifyAddress` matches both zkLogin address forms.
	if (newSigners.length === 0 && toRemove.some((a) => currentKey.verifyAddress(a))) {
		throw new AddressAliasError(
			`Removing ${currentKey.toSuiAddress()}, the current signer's signing address, needs a signer in \`add\` to sign the removal`,
		);
	}
	const remover = newSigners[0] ?? { signer, publicKey: currentKey };

	// The last `prepare()`'s plan, for the step methods.
	let steps: AddressAliasStep[] | undefined;
	// Whether `run()` may use `steps`: only until a step method or a run has used them.
	let unused = false;
	let objectId: string | undefined;

	async function prepare({ signal }: { signal?: AbortSignal } = {}): Promise<AddressAliasPlan> {
		// A plan from an earlier `prepare()` is stale once a new one starts, even if this one throws.
		unused = false;
		// Read for the alias set's object ID and whether `enable` is needed. The other checks only
		// turn would-be Move aborts and signature failures into clearer errors.
		const { addressAliases } = await client.core.getAddressAliases({ address, signal });
		objectId = addressAliases.objectId;
		const aliases = addressAliases.aliases.map((a) => normalizeSuiAddress(a));

		// What's already done is skipped, so running an update again finishes it or does nothing.
		const isAlias = (key: PublicKey) => aliases.some((a) => key.verifyAddress(a));
		const toAdd = newSigners.filter(({ publicKey }) => !isAlias(publicKey));
		const removing = toRemove.filter((a) => aliases.includes(a));

		const current = { signer, publicKey: currentKey };
		const planned: AddressAliasStep[] = [];
		if (toAdd.length > 0) {
			planned.push({ step: 'add', aliases: toAdd.map(({ alias }) => alias), ...current });
		}
		if (removing.length > 0) {
			const { signer: s, publicKey } = remover;
			planned.push({ step: 'remove', aliases: removing, signer: s, publicKey });
		}
		if (!addressAliases.enabled && planned.length > 0) {
			planned.unshift({ step: 'enable', ...current });
		}

		// Signers are only checked for the steps they sign, so a finished update can run again.
		if (planned.some((s) => s.signer === signer) && !isAlias(currentKey)) {
			throw new AddressAliasError(
				addressAliases.enabled
					? `The current signer's key (${currentKey.toSuiAddress()}) is not an alias of ${address}`
					: `Aliases of ${address} aren't enabled yet, so the current signer must be its own key, not ${currentKey.toSuiAddress()}`,
			);
		}
		if (aliases.length + toAdd.length > MAX_ALIASES) {
			throw new AddressAliasError(
				`Adding ${toAdd.length} aliases would give ${address} more than ${MAX_ALIASES}; remove some first`,
			);
		}

		// Signers in `add` that aren't aliases yet, and the first one if it signs `remove`, prove
		// their key.
		const proving = newSigners.filter(
			(s) => toAdd.includes(s) || (removing.length > 0 && s === remover),
		);
		for (const { signer: s, publicKey, alias } of proving) {
			const message = new TextEncoder().encode(`Verify ${alias} as an address alias of ${address}`);
			const { signature } = await s.signPersonalMessage(message);
			// The checks used the reported key, so it must be the key that signs.
			checkSignedWith(signature, publicKey, `signer in \`add\` (${alias})`);
			// Check the key against its own address, not the account's alias set.
			const result = await client.core.verifySignature({
				personalMessage: message,
				signature,
				address: alias,
				checkAddressAliases: false,
				signal,
			});
			if (!result.valid) {
				throw new AddressAliasError(
					`The signer for ${alias} can't sign for its address: ${result.reason ?? 'invalid signature'}`,
				);
			}
		}

		steps = planned;
		unused = true;
		return {
			steps,
			alreadyAdded: newSigners
				.filter((s) => !toAdd.includes(s))
				.map(({ publicKey }) => aliases.find((a) => publicKey.verifyAddress(a))!),
			alreadyRemoved: toRemove.filter((a) => !removing.includes(a)),
		};
	}

	function stepOf(step: AddressAliasStepName) {
		if (!steps) throw new AddressAliasError(`Call prepare() before ${step}()`);
		const found = steps.find((s) => s.step === step);
		if (!found) throw new AddressAliasError(`This update has no ${step} step`);
		unused = false;
		return found;
	}

	function build(step: AddressAliasStep) {
		const tx = new Transaction();
		tx.setSender(address);
		if (step.step === 'enable') {
			tx.moveCall({
				target: '0x2::address_alias::enable',
				arguments: [tx.object(SUI_ADDRESS_ALIAS_STATE_OBJECT_ID)],
			});
		} else {
			for (const alias of step.aliases) {
				tx.moveCall({
					target: `0x2::address_alias::${step.step}`,
					arguments: [tx.object(objectId!), tx.pure.address(alias)],
				});
			}
		}
		return tx;
	}

	async function* run({ signal }: { signal?: AbortSignal } = {}) {
		const planned = unused ? steps! : (await prepare({ signal })).steps;
		unused = false;
		for (const planStep of planned) {
			const { step, signer: stepSigner, publicKey } = planStep;
			// `build()` takes no signal, so check it before building and signing.
			signal?.throwIfAborted();
			// These transactions only make the alias calls built here, so allow restricted calls.
			const bytes = await build(planStep).build({ client, restrictedMoveCalls: [] });
			signal?.throwIfAborted();
			const { signature } = await stepSigner.signTransaction(bytes);
			// The checks used the reported key, so it must be the key that signed.
			const role = publicKey === currentKey ? 'current signer' : 'first signer in `add`';
			checkSignedWith(signature, publicKey, role);
			const result = await client.core.executeTransaction({
				transaction: bytes,
				signatures: [signature],
				include: { effects: true },
				signal,
			});
			// The chain has moved on, so any stored plan, including one a prepare() made while this
			// run was paused, is stale.
			steps = undefined;
			unused = false;
			if (result.FailedTransaction) {
				throw new AddressAliasError(
					`The ${step} transaction ${result.FailedTransaction.digest} failed: ${result.FailedTransaction.status.error?.message}`,
				);
			}
			const { digest } = result.Transaction;
			// The next step's build needs this one's changes.
			try {
				await client.core.waitForTransaction({ result, signal });
			} catch (cause) {
				throw new AddressAliasError(
					`The ${step} transaction ${digest} succeeded, but waiting for it failed`,
					{ cause },
				);
			}
			yield { step, digest };
		}
	}

	return {
		prepare,
		enable: () => build(stepOf('enable')),
		add: () => build(stepOf('add')),
		remove: () => build(stepOf('remove')),
		run,
	};
}
