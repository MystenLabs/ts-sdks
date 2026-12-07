// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import type { PublicKey, SignatureScheme } from '@mysten/sui/cryptography';
import { SIGNATURE_FLAG_TO_SCHEME, Signer } from '@mysten/sui/cryptography';
import type { DAppKit } from '../core/index.js';
import type { Networks } from './networks.js';
import type { Transaction } from '@mysten/sui/transactions';
import { normalizeSuiAddress, toBase64 } from '@mysten/sui/utils';
import { publicKeyFromSuiBytes } from '@mysten/sui/verify';
import type { TransactionResultWithEffects } from './transaction-result.js';

/**
 * A `Signer` for the connected wallet account. Signing goes through the wallet.
 *
 * `toSuiAddress()` is the connected account's address. `getPublicKey()` is the key the wallet
 * reports for the account, which for an account that signs through an address alias derives a
 * different address. To check a signature for the account, use `verifyPersonalMessageSignature` or
 * `verifyTransactionSignature` from `@mysten/sui/verify` with `{ client, address }`.
 */
export class CurrentAccountSigner<TNetworks extends Networks = Networks> extends Signer {
	#dAppKit: DAppKit<TNetworks>;

	constructor(dAppKit: DAppKit<TNetworks>) {
		super();
		this.#dAppKit = dAppKit;
	}

	#getAccount() {
		const { account } = this.#dAppKit.stores.$connection.get();

		if (!account) {
			throw new Error('No account is connected.');
		}

		return account;
	}

	override toSuiAddress(): string {
		return normalizeSuiAddress(this.#getAccount().address);
	}

	override getKeyScheme(): SignatureScheme {
		return SIGNATURE_FLAG_TO_SCHEME[
			this.getPublicKey().flag() as keyof typeof SIGNATURE_FLAG_TO_SCHEME
		];
	}

	override getPublicKey(): PublicKey {
		const account = this.#getAccount();
		const client = this.#dAppKit.stores.$currentClient.get();
		const address = normalizeSuiAddress(account.address);
		const bytes = new Uint8Array(account.publicKey);

		const publicKey = publicKeyFromSuiBytes(bytes, { client });

		// A zkLogin key also derives a legacy address; parse it as that one when it is the account's.
		if (publicKey.toSuiAddress() !== address && publicKey.verifyAddress(address)) {
			return publicKeyFromSuiBytes(bytes, { client, address });
		}

		return publicKey;
	}

	override sign(_data: Uint8Array): never {
		throw new Error(
			'CurrentAccountSigner does not support signing directly. Use `signTransaction` or `signPersonalMessage` instead.',
		);
	}

	override async signTransaction(bytes: Uint8Array) {
		return this.#dAppKit.signTransaction({
			transaction: toBase64(bytes),
		});
	}

	override async signPersonalMessage(bytes: Uint8Array) {
		return this.#dAppKit.signPersonalMessage({
			message: bytes,
		});
	}

	override async signAndExecuteTransaction({
		transaction,
	}: {
		transaction: Transaction;
	}): Promise<TransactionResultWithEffects> {
		return this.#dAppKit.signAndExecuteTransaction({
			transaction,
		});
	}
}
