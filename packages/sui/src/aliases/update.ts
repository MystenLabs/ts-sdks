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
	/**
	 * Members to add to the account's alias set: a signer or public key adds its key's address, and
	 * a string adds that address. The first signer here signs `remove`. An address is matched exactly
	 * and not checked, so the other zkLogin address form of an existing alias is added again, taking a
	 * second slot; pass the public key to match both forms.
	 */
	add?: (Signer | PublicKey | string)[];
	/**
	 * Addresses to take out of the account's alias set. One that isn't an alias (a mistyped address,
	 * or the wrong address form) is skipped, not an error, and `run()` doesn't report it: call
	 * `prepare()` and check `alreadyRemoved` before `run()`.
	 */
	remove?: string[];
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

export interface AddressAliasPlan {
	/** The transactions to run, in order. Empty when there's nothing left to do. */
	steps: AddressAliasStep[];
	/** Addresses in the set that entries in `add` already match, so aren't added again. */
	alreadyAdded: string[];
	/** Addresses in `remove` that aren't aliases, so aren't removed. */
	alreadyRemoved: string[];
}

export interface AddressAliasUpdate {
	/**
	 * Reads the account's alias set and plans what's left to do against it. It doesn't ask any
	 * signer to sign. The step methods build their transactions from the latest call's plan, and
	 * throw if there is none or if `run()` has started or submitted a transaction since that call
	 * started.
	 */
	prepare(options?: { signal?: AbortSignal }): Promise<AddressAliasPlan>;
	/**
	 * The `enable` transaction, signed by the current signer. Unlike `run()`, nothing checks that
	 * the signature was made with the step's `publicKey`.
	 */
	enable(): Transaction;
	/**
	 * The `add` transaction, signed by the current signer. Unlike `run()`, nothing checks that the
	 * signature was made with the step's `publicKey`.
	 */
	add(): Transaction;
	/**
	 * The `remove` transaction, signed by its step's `signer`. Unlike `run()`, nothing checks that
	 * the signature was made with the step's `publicKey`: check it before submitting, or a signer
	 * that signs with a different key could remove that key.
	 */
	remove(): Transaction;
	/**
	 * Plans from the chain like `prepare()`, then signs, executes and waits for each step, yielding
	 * after each one. Before submitting, it checks that each signature was made with the key its
	 * signer reported. Calling it again finishes an update that stopped partway, or does nothing.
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

interface Member {
	/** The address `add` puts in the set. */
	address: string;
	/** Absent for an address. Matching by key covers both zkLogin address forms. */
	publicKey?: PublicKey;
	signer?: Signer;
}

function memberOf(entry: Signer | PublicKey | string): Member {
	if (typeof entry === 'string') {
		const address = normalizeSuiAddress(entry);
		if (!entry || !isValidSuiAddress(address)) {
			throw new AddressAliasError(`Invalid address in \`add\`: ${entry}`);
		}
		return { address };
	}
	if ('getPublicKey' in entry) {
		const publicKey = publicKeyOf(entry, 'signer in `add`');
		return { address: publicKey.toSuiAddress(), publicKey, signer: entry };
	}
	return { address: entry.toSuiAddress(), publicKey: entry };
}

function matches(member: Member, address: string) {
	return member.publicKey ? member.publicKey.verifyAddress(address) : member.address === address;
}

function sameMember(a: Member, b: Member) {
	if (a.publicKey && b.publicKey)
		return a.publicKey.toSuiPublicKey() === b.publicKey.toSuiPublicKey();
	return a.publicKey ? matches(a, b.address) : matches(b, a.address);
}

/**
 * Adds members to an account's alias set, then removes addresses from it, over up to three
 * transactions: `enable` (only when the account has no alias set yet), `add` and `remove`. It skips
 * what's already done: an entry in `add` that's already an alias, and an address in `remove` that
 * isn't one. Running it again after a partial failure finishes the update, and after success does
 * nothing.
 *
 * Every transaction is signed by a key that is still an alias after it executes. `enable` and `add`
 * are signed by `signer`, and `remove` by the first signer in `add`, or by `signer` when `add` has
 * no signers. Signers are identified by their signing key, not `toSuiAddress()`.
 */
export function updateAddressAliases(options: UpdateAddressAliasesOptions): AddressAliasUpdate {
	const { client, signer } = options;
	const currentKey = publicKeyOf(signer, 'current signer');
	// The sender. `signer` may sign with an alias's key, so this isn't its signing address.
	const address = normalizeSuiAddress(signer.toSuiAddress());
	const members = (options.add ?? []).map(memberOf);
	const toRemove = (options.remove ?? []).map((a) => {
		const normalized = normalizeSuiAddress(a);
		if (!a || !isValidSuiAddress(normalized)) {
			throw new AddressAliasError(`Invalid address in \`remove\`: ${a}`);
		}
		return normalized;
	});

	if (members.length === 0 && toRemove.length === 0) {
		throw new AddressAliasError('Pass at least one entry in `add` or `remove`');
	}
	const duplicate = toRemove.find((a, i) => toRemove.indexOf(a) !== i);
	if (duplicate) throw new AddressAliasError(`${duplicate} is in \`remove\` more than once`);
	members.forEach((member, i) => {
		if (members.slice(0, i).some((m) => sameMember(m, member))) {
			throw new AddressAliasError(`${member.address} is in \`add\` more than once`);
		}
		if (toRemove.some((a) => matches(member, a))) {
			throw new AddressAliasError(`${member.address} is in both \`add\` and \`remove\``);
		}
	});
	// Every transaction is signed by a key that is still an alias after it executes. The first
	// signer in `add` signs `remove`, and isn't in `remove` (checked above). Without one, the current
	// signer does, so it can't remove itself. `verifyAddress` matches both zkLogin address forms.
	const firstSigner = members.find((m) => m.signer);
	if (!firstSigner && toRemove.some((a) => currentKey.verifyAddress(a))) {
		throw new AddressAliasError(
			`Removing ${currentKey.toSuiAddress()}, the current signer's signing address, needs a signer in \`add\` to sign the removal`,
		);
	}
	const current = { signer, publicKey: currentKey };
	const remover = firstSigner
		? { signer: firstSigner.signer!, publicKey: firstSigner.publicKey! }
		: current;
	const roles: Record<AddressAliasStepName, string> = {
		enable: 'current signer',
		add: 'current signer',
		remove: firstSigner ? 'first signer in `add`' : 'current signer',
	};

	// run() bumps this when it starts and before each submit, making plans read before then stale.
	let generation = 0;
	// The latest prepare()'s plan, for the step methods.
	let latest: { generation: number; steps: AddressAliasStep[]; objectId: string } | undefined;

	async function prepare({ signal }: { signal?: AbortSignal } = {}): Promise<AddressAliasPlan> {
		const started = generation;
		// The previous plan is stale once a new one starts, even if this one throws.
		latest = undefined;
		const { objectId, ...result } = await plan(signal);
		if (generation === started) latest = { generation, steps: result.steps, objectId };
		return result;
	}

	async function plan(signal?: AbortSignal) {
		// Read for the alias set's object ID and whether `enable` is needed. The other checks only
		// turn would-be Move aborts and signature failures into clearer errors.
		const { addressAliases } = await client.core.getAddressAliases({ address, signal });
		const aliases = addressAliases.aliases.map((a) => normalizeSuiAddress(a));

		// What's already done is skipped, so running an update again finishes it or does nothing.
		const toAdd = members.filter((m) => !aliases.some((a) => matches(m, a)));
		const removing = toRemove.filter((a) => aliases.includes(a));

		const planned: AddressAliasStep[] = [];
		if (toAdd.length > 0) {
			planned.push({ step: 'add', aliases: toAdd.map((m) => m.address), ...current });
		}
		if (removing.length > 0) planned.push({ step: 'remove', aliases: removing, ...remover });
		if (!addressAliases.enabled && planned.length > 0) {
			planned.unshift({ step: 'enable', ...current });
		}

		// Signers are only checked for the steps they sign, so a finished update can run again.
		const currentSigns = planned.some((s) => roles[s.step] === 'current signer');
		if (currentSigns && !aliases.some((a) => currentKey.verifyAddress(a))) {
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

		return {
			steps: planned,
			objectId: addressAliases.objectId,
			alreadyAdded: members
				.filter((m) => !toAdd.includes(m))
				.map((m) => aliases.find((a) => matches(m, a))!),
			alreadyRemoved: toRemove.filter((a) => !removing.includes(a)),
		};
	}

	function buildStep(step: AddressAliasStepName) {
		if (latest?.generation !== generation) {
			throw new AddressAliasError(`Call prepare() before ${step}()`);
		}
		const found = latest.steps.find((s) => s.step === step);
		if (!found) throw new AddressAliasError(`This update has no ${step} step`);
		return build(found, latest.objectId);
	}
	function build(step: AddressAliasStep, objectId: string) {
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
					arguments: [tx.object(objectId), tx.pure.address(alias)],
				});
			}
		}
		return tx;
	}

	async function* run({ signal }: { signal?: AbortSignal } = {}) {
		// Plans read before this run may be out of date: it may submit, or find their steps done.
		generation++;
		const { steps: planned, objectId } = await plan(signal);
		for (const planStep of planned) {
			const { step, signer: stepSigner, publicKey } = planStep;
			// `build()` takes no signal, so check it before building and signing.
			signal?.throwIfAborted();
			// These transactions only make the alias calls built here, so allow restricted calls.
			const bytes = await build(planStep, objectId).build({ client, restrictedMoveCalls: [] });
			signal?.throwIfAborted();
			const { signature } = await stepSigner.signTransaction(bytes);
			// The checks used the reported key, so it must be the key that signed.
			checkSignedWith(signature, publicKey, roles[step]);
			// Executing makes every plan read so far stale, so the step methods need a new prepare().
			generation++;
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
		prepare,
		enable: () => buildStep('enable'),
		add: () => buildStep('add'),
		remove: () => buildStep('remove'),
		run,
	};
}
