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

export interface SetAddressAliasesOptions {
	client: ClientWithCoreApi;
	/**
	 * Every alias the account should have afterwards; current aliases not listed here are removed. A
	 * public key matches both zkLogin address forms of its key, and an address matches only itself.
	 */
	aliases: (PublicKey | string)[];
	/**
	 * Signs `enable` and `add`, with a key that is a current alias. Its `toSuiAddress()` is the
	 * account: pass the account's own key, or a current alias's signer from `forAddress(account)`.
	 */
	currentSigner: Signer;
	/**
	 * Signs `remove`, so its key must be in `aliases`. Defaults to `currentSigner`, which then has to
	 * be in `aliases` too.
	 */
	newSigner?: Signer;
}

export type AddressAliasStepName = AddressAliasStep['step'];

/** A transaction to run. `publicKey` is the key `signer` must sign it with. */
export type AddressAliasStep =
	| { step: 'enable'; signer: Signer; publicKey: PublicKey }
	| { step: 'add'; aliases: string[]; signer: Signer; publicKey: PublicKey }
	| { step: 'remove'; aliases: string[]; signer: Signer; publicKey: PublicKey };

export interface AddressAliasStepResult {
	step: AddressAliasStepName;
	digest: string;
}

export interface AddressAliasUpdate {
	/**
	 * For submitting the steps yourself; `run()` doesn't need it. Reads the account's alias set and
	 * returns the steps that turn it into `aliases`, in order, or none when it already matches. It
	 * doesn't ask any signer to sign. The step methods build from the latest `prepare()`: call it
	 * again after a run or after submitting steps.
	 */
	prepare(options?: { signal?: AbortSignal }): Promise<AddressAliasStep[]>;
	/** The `enable` transaction, signed by the current signer. */
	enable(): Transaction;
	/** The `add` transaction, signed by the current signer. */
	add(): Transaction;
	/**
	 * The `remove` transaction, signed by its step's `signer`. Unlike `run()`, nothing checks that
	 * the signature was made with the step's `publicKey`: check it before submitting, with
	 * `publicKey.verifyTransaction(bytes, signature)`, or a signer that signs with a different key
	 * could remove that key.
	 */
	remove(): Transaction;
	/**
	 * Plans like `prepare()`, then signs, executes and waits for each step, yielding after each one.
	 * Before submitting, it checks that each signature was made with the key its signer reported.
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

interface Entry {
	/** The address `add` puts in the set. */
	address: string;
	/** Absent for an address. Matching by key covers both zkLogin address forms. */
	publicKey?: PublicKey;
}

function entryOf(alias: PublicKey | string): Entry {
	if (typeof alias !== 'string') return { address: alias.toSuiAddress(), publicKey: alias };
	const address = normalizeSuiAddress(alias);
	if (!alias || !isValidSuiAddress(address)) {
		throw new AddressAliasError(`Invalid address in \`aliases\`: ${alias}`);
	}
	return { address };
}

function matches(entry: Entry, address: string) {
	return entry.publicKey ? entry.publicKey.verifyAddress(address) : entry.address === address;
}

function hasKey(entry: Entry, key: PublicKey) {
	return entry.publicKey
		? entry.publicKey.toSuiPublicKey() === key.toSuiPublicKey()
		: key.verifyAddress(entry.address);
}

/**
 * Sets an account's alias set to `aliases`, over up to three transactions: `enable` (only when the
 * account has no alias set yet), `add` and `remove`. It throws before asking anyone to sign when
 * the account's alias set or the options don't allow the update.
 *
 * Every transaction is signed by a key that is still an alias after it executes: `enable` and `add`
 * by `currentSigner`, and `remove` by `newSigner`, or `currentSigner` if no `newSigner` is passed
 * (its key must then be in `aliases`).
 */
export function setAddressAliases(options: SetAddressAliasesOptions): AddressAliasUpdate {
	const { client, currentSigner, newSigner } = options;
	const currentKey = publicKeyOf(currentSigner, 'current signer');
	const newKey = newSigner && publicKeyOf(newSigner, 'new signer');
	// The sender. `currentSigner` may sign with an alias's key, so this isn't its signing address.
	const account = normalizeSuiAddress(currentSigner.toSuiAddress());
	const entries = options.aliases.map(entryOf);

	if (entries.length === 0) throw new AddressAliasError('Pass at least one entry in `aliases`');
	if (entries.length > MAX_ALIASES) {
		throw new AddressAliasError(`An account has at most ${MAX_ALIASES} aliases`);
	}
	entries.forEach((entry, i) => {
		const duplicate = entries
			.slice(0, i)
			.some((e) => (e.publicKey ? matches(e, entry.address) : matches(entry, e.address)));
		if (duplicate) {
			throw new AddressAliasError(`${entry.address} is in \`aliases\` more than once`);
		}
	});
	if (newKey && !entries.some((e) => hasKey(e, newKey))) {
		throw new AddressAliasError(
			`The new signer's key (${newKey.toSuiAddress()}) isn't in \`aliases\``,
		);
	}
	const current = { signer: currentSigner, publicKey: currentKey };
	const remover = newSigner ? { signer: newSigner, publicKey: newKey! } : current;

	async function plan(signal?: AbortSignal) {
		const { addressAliases } = await client.core.getAddressAliases({ address: account, signal });
		// Without an alias set, only the account's own key signs for it.
		const set = addressAliases.enabled
			? addressAliases.aliases.map((a) => normalizeSuiAddress(a))
			: [account];

		const toAdd = entries.filter((e) => !set.some((a) => matches(e, a)));
		const toRemove = set.filter((a) => !entries.some((e) => matches(e, a)));

		const steps: AddressAliasStep[] = [];
		if (toAdd.length > 0) {
			steps.push({ step: 'add', aliases: toAdd.map((e) => e.address), ...current });
		}
		if (toRemove.length > 0) steps.push({ step: 'remove', aliases: toRemove, ...remover });
		if (!addressAliases.enabled && steps.length > 0) steps.unshift({ step: 'enable', ...current });

		// Every transaction is signed by a key that is still an alias after it executes. A `newSigner`
		// was checked to be in `aliases` above.
		if (toRemove.length > 0 && !newSigner && !entries.some((e) => hasKey(e, currentKey))) {
			throw new AddressAliasError(
				`The current signer's key (${currentKey.toSuiAddress()}) isn't in \`aliases\`, so pass a \`newSigner\` from \`aliases\` to sign the removal`,
			);
		}
		if (
			steps.some((s) => s.signer === currentSigner) &&
			!set.some((a) => currentKey.verifyAddress(a))
		) {
			throw new AddressAliasError(
				addressAliases.enabled
					? `The current signer's key (${currentKey.toSuiAddress()}) is not an alias of ${account}`
					: `Aliases of ${account} aren't enabled yet, so the current signer must be its own key, not ${currentKey.toSuiAddress()}`,
			);
		}
		// `add` runs before `remove`, and the limit applies to each transaction.
		if (set.length + toAdd.length > MAX_ALIASES) {
			throw new AddressAliasError(
				`Adding ${toAdd.length} aliases before removing ${toRemove.length} would give ${account} more than ${MAX_ALIASES}; set a smaller alias set first, then add the rest`,
			);
		}

		return { steps, objectId: addressAliases.objectId };
	}

	function build(step: AddressAliasStep, objectId: string) {
		const tx = new Transaction();
		tx.setSender(account);
		if (step.step === 'enable') {
			tx.moveCall({
				target: '0x2::address_alias::enable',
				arguments: [tx.object(SUI_ADDRESS_ALIAS_STATE_OBJECT_ID)],
			});
		} else {
			for (const alias of step.aliases) {
				tx.moveCall({
					target: `0x2::address_alias::${step.step}`,
					arguments: [tx.object(objectId), tx.pure.address(alias)],
				});
			}
		}
		return tx;
	}

	let latest: { steps: AddressAliasStep[]; objectId: string } | undefined;

	function buildStep(name: AddressAliasStepName) {
		if (!latest) throw new AddressAliasError(`Call prepare() before ${name}()`);
		const step = latest.steps.find((s) => s.step === name);
		if (!step) throw new AddressAliasError(`This update has no ${name} step`);
		return build(step, latest.objectId);
	}

	async function* run({ signal }: { signal?: AbortSignal } = {}) {
		const { steps, objectId } = await plan(signal);
		for (const planned of steps) {
			const { step, signer, publicKey } = planned;
			// `build()` takes no signal, so check it before building and signing.
			signal?.throwIfAborted();
			// These transactions only make the alias calls built here, so allow restricted calls.
			const bytes = await build(planned, objectId).build({ client, restrictedMoveCalls: [] });
			signal?.throwIfAborted();
			const { signature } = await signer.signTransaction(bytes);
			// The checks used the reported key, so it must be the key that signed.
			checkSignedWith(
				signature,
				publicKey,
				step === 'remove' && newSigner ? 'new signer' : 'current signer',
			);
			const result = await client.core.executeTransaction({
				transaction: bytes,
				signatures: [signature],
				include: { effects: true },
				signal,
			});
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
		async prepare({ signal } = {}) {
			latest = undefined;
			latest = await plan(signal);
			return latest.steps;
		},
		enable: () => buildStep('enable'),
		add: () => buildStep('add'),
		remove: () => buildStep('remove'),
		run,
	};
}
