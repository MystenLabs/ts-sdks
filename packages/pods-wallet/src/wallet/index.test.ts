// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const channel = vi.hoisted(() => ({ send: vi.fn(), close: vi.fn() }));
vi.mock('@mysten/window-wallet-core', async (original) => ({
	...(await original<typeof import('@mysten/window-wallet-core')>()),
	DappPostMessageChannel: vi.fn(function () {
		return channel;
	}),
}));

import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { MultiSigPublicKey } from '@mysten/sui/multisig';
import { toBase64 } from '@mysten/sui/utils';
import { publicKeyFromSuiBytes } from '@mysten/sui/verify';
import { DappPostMessageChannel } from '@mysten/window-wallet-core';

import {
	PodsProposalCancelledError,
	PodsProposalMismatchError,
	PodsProposalStatusError,
	PodsWallet,
} from './index.js';

const POD = '0x' + 'ab'.repeat(32);
const DIGEST = 'DiGeSt';

function session(account: Record<string, unknown> = {}) {
	const payload = {
		exp: 9999999999,
		iat: 1,
		iss: 'pods',
		aud: 'https://dapp.example',
		payload: { accounts: [{ address: POD, publicKey: 'AQID', label: 'Treasury', ...account }] },
	};
	return `e30.${btoa(JSON.stringify(payload)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}.signature`;
}

function wallet(account?: Record<string, unknown>) {
	vi.stubGlobal('localStorage', { getItem: () => session(account), setItem: vi.fn() });
	return new PodsWallet({ name: 'test' });
}

const executed = {
	status: 'success',
	digest: DIGEST,
	bytes: 'Ynl0ZXM=',
	signature: 'c2ln',
	effects: 'ZWZmZWN0cw==',
};

const STATUS_URL = 'https://api.test/s';

const answer = (body: unknown, status = 200) =>
	Promise.resolve({ ok: status < 300, status, json: async () => body } as Response);
const notJson = () =>
	Promise.resolve({
		ok: true,
		status: 200,
		json: async () => {
			throw new SyntaxError('Unexpected token <');
		},
	} as unknown as Response);
const offline = () => Promise.reject(new TypeError('offline'));

const transaction = { toJSON: async () => '{"tx":1}' };

function signAndExecute(instance: PodsWallet, signal?: AbortSignal) {
	return instance.features['sui:signAndExecuteTransaction'].signAndExecuteTransaction({
		transaction,
		account: instance.accounts[0],
		chain: 'sui:testnet',
		signal,
	});
}

/** Proposes through the window, then follows the proposal while `fetch` answers `reads` in turn. */
function follow(reads: (() => Promise<Response>)[], signal?: AbortSignal) {
	const instance = wallet();
	channel.send.mockResolvedValue({
		type: 'sign-and-execute-transaction-proposed',
		digest: DIGEST,
		statusUrl: STATUS_URL,
	});
	const fetchMock = vi.fn();
	for (const read of reads) fetchMock.mockImplementationOnce(read);
	vi.stubGlobal('fetch', fetchMock);
	return { result: signAndExecute(instance, signal), fetchMock };
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe('accounts', () => {
	it('lists each shared pod with its name and only sign-and-execute', () => {
		const [account] = wallet().accounts;
		expect(account.address).toBe(POD);
		expect(account.label).toBe('Treasury');
		expect(account.publicKey).toEqual(new Uint8Array([1, 2, 3]));
		expect(account.features).toEqual(['sui:signAndExecuteTransaction']);
	});

	it('never advertises a feature the wallet does not implement', () => {
		const instance = wallet({
			features: ['sui:signPersonalMessage', 'sui:signAndExecuteTransaction'],
		});
		expect(instance.accounts[0].features).toEqual(['sui:signAndExecuteTransaction']);
		expect(instance.accounts[0].features.every((feature) => feature in instance.features)).toBe(
			true,
		);
	});

	it('keeps the networks the session names', () => {
		expect(wallet({ chains: ['sui:testnet'] }).accounts[0].chains).toEqual(['sui:testnet']);
	});

	it('never offers devnet, which Pods does not support', () => {
		const instance = wallet({ chains: ['sui:devnet', 'sui:mainnet'] });
		expect(instance.chains).not.toContain('sui:devnet');
		expect(instance.accounts[0].chains).toEqual(['sui:mainnet']);
		expect(wallet().accounts[0].chains).not.toContain('sui:devnet');
	});

	it("carries the pod's multisig key, which rebuilds the pod's address", () => {
		const multisig = MultiSigPublicKey.fromPublicKeys({
			threshold: 2,
			publicKeys: [Ed25519Keypair.generate(), Ed25519Keypair.generate()].map((keypair) => ({
				publicKey: keypair.getPublicKey(),
				weight: 1,
			})),
		});
		// Pods sends the key with its scheme flag, as dApp Kit's `CurrentAccountSigner` reads it.
		const [account] = wallet({
			address: multisig.toSuiAddress(),
			publicKey: toBase64(multisig.toSuiBytes()),
		}).accounts;
		expect(publicKeyFromSuiBytes(new Uint8Array(account.publicKey)).toSuiAddress()).toBe(
			account.address,
		);
	});

	it('has no message signing or sign-only features', () => {
		const { features } = wallet();
		expect(Object.keys(features).sort()).toEqual([
			'standard:connect',
			'standard:disconnect',
			'standard:events',
			'sui:signAndExecuteTransaction',
		]);
	});
});

describe('following a proposal', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('polls until the proposal runs, retrying reads that may pass later, then returns its execution', async () => {
		const { result, fetchMock } = follow([
			() => answer({ status: 'pending', digest: DIGEST }),
			offline,
			() => answer({ error: 'busy' }, 503),
			() => answer({ error: 'slow down' }, 429),
			() => answer({ error: 'timeout' }, 408),
			notJson,
			() => answer(executed),
		]);
		await vi.runAllTimersAsync();

		await expect(result).resolves.toEqual({
			digest: DIGEST,
			bytes: executed.bytes,
			signature: executed.signature,
			effects: executed.effects,
		});
		expect(fetchMock).toHaveBeenCalledTimes(7);
		expect(fetchMock).toHaveBeenCalledWith(STATUS_URL, {
			credentials: 'omit',
			cache: 'no-store',
			signal: undefined,
		});
	});

	it('waits twice as long after each failed read in a row, and resets once Pods answers', async () => {
		const { result, fetchMock } = follow([
			offline,
			offline,
			offline,
			() => answer({ status: 'pending', digest: DIGEST }),
			() => answer(executed),
		]);
		const reads = async (ms: number) => {
			await vi.advanceTimersByTimeAsync(ms);
			return fetchMock.mock.calls.length;
		};

		expect(await reads(0)).toBe(1);
		expect(await reads(5_999)).toBe(1);
		expect(await reads(1)).toBe(2);
		expect(await reads(11_999)).toBe(2);
		expect(await reads(1)).toBe(3);
		expect(await reads(23_999)).toBe(3);
		expect(await reads(1)).toBe(4);
		// Pending: back to the usual interval.
		expect(await reads(3_000)).toBe(5);
		await expect(result).resolves.toMatchObject({ digest: DIGEST });
	});

	it('resolves a transaction that ran and failed, as executed', async () => {
		const { result } = follow([() => answer({ ...executed, status: 'failure' })]);
		await expect(result).resolves.toMatchObject({ digest: DIGEST });
	});

	it('rejects once the proposal is cancelled', async () => {
		const { result } = follow([() => answer({ status: 'cancelled', digest: DIGEST })]);
		await expect(result).rejects.toBeInstanceOf(PodsProposalCancelledError);
	});

	it('rejects an answer about another transaction', async () => {
		const { result } = follow([() => answer({ ...executed, digest: 'other' })]);
		await expect(result).rejects.toBeInstanceOf(PodsProposalMismatchError);
	});

	it.each([400, 403, 404, 410])('stops when the status URL answers %i', async (status) => {
		const { result, fetchMock } = follow([() => answer({ error: 'no' }, status)]);
		await expect(result).rejects.toBeInstanceOf(PodsProposalStatusError);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('stops at a status this adapter cannot read', async () => {
		const { result } = follow([() => answer({ status: 'expired', digest: DIGEST })]);
		await expect(result).rejects.toThrow("can't read");
	});
});

describe('aborting', () => {
	it('opens no window once aborted', async () => {
		const reason = new Error('left the page');
		await expect(signAndExecute(wallet(), AbortSignal.abort(reason))).rejects.toBe(reason);
		expect(DappPostMessageChannel).not.toHaveBeenCalled();
	});

	it('closes the window without sending the request when aborted while serializing', async () => {
		const instance = wallet();
		const controller = new AbortController();
		const result = instance.features['sui:signAndExecuteTransaction'].signAndExecuteTransaction({
			transaction: {
				toJSON: async () => {
					controller.abort();
					return '{"tx":1}';
				},
			},
			account: instance.accounts[0],
			chain: 'sui:testnet',
			signal: controller.signal,
		});
		await expect(result).rejects.toMatchObject({ name: 'AbortError' });
		expect(channel.close).toHaveBeenCalledTimes(1);
		expect(channel.send).not.toHaveBeenCalled();
	});

	it('closes the window when aborted before Pods answers', async () => {
		const instance = wallet();
		channel.send.mockReturnValue(new Promise(() => {}));
		const controller = new AbortController();
		const result = signAndExecute(instance, controller.signal);
		await vi.waitFor(() => expect(channel.send).toHaveBeenCalled());

		controller.abort();
		await expect(result).rejects.toMatchObject({ name: 'AbortError' });
		expect(channel.close).toHaveBeenCalledTimes(1);
	});

	it('stops following the proposal when aborted', async () => {
		vi.useFakeTimers();
		const controller = new AbortController();
		const { result, fetchMock } = follow(
			[() => answer({ status: 'pending', digest: DIGEST })],
			controller.signal,
		);
		await vi.advanceTimersByTimeAsync(0);
		expect(fetchMock).toHaveBeenCalledWith(
			STATUS_URL,
			expect.objectContaining({ signal: controller.signal }),
		);

		controller.abort();
		await expect(result).rejects.toMatchObject({ name: 'AbortError' });
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		vi.useRealTimers();
	});
});

describe('signAndExecuteTransaction', () => {
	it('sends the session and follows the proposal the window answers with', async () => {
		vi.useFakeTimers();
		const instance = wallet();
		channel.send.mockResolvedValue({
			type: 'sign-and-execute-transaction-proposed',
			digest: DIGEST,
			statusUrl: STATUS_URL,
		});
		const fetchMock = vi
			.fn()
			.mockReturnValueOnce(answer({ status: 'pending', digest: DIGEST }))
			.mockReturnValueOnce(answer(executed));
		vi.stubGlobal('fetch', fetchMock);

		const result = instance.features['sui:signAndExecuteTransaction'].signAndExecuteTransaction({
			transaction,
			account: instance.accounts[0],
			chain: 'sui:testnet',
		});
		await vi.runAllTimersAsync();

		await expect(result).resolves.toMatchObject({ digest: DIGEST, effects: executed.effects });
		expect(channel.send).toHaveBeenCalledWith({
			type: 'sign-and-execute-transaction',
			transaction: '{"tx":1}',
			address: POD,
			chain: 'sui:testnet',
			session: session(),
		});
		vi.useRealTimers();
	});

	it('opens no window without a session', async () => {
		vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
		const instance = new PodsWallet({ name: 'test' });
		await expect(
			instance.features['sui:signAndExecuteTransaction'].signAndExecuteTransaction({
				transaction,
				account: { address: POD } as never,
				chain: 'sui:testnet',
			}),
		).rejects.toThrow('No session found');
		expect(DappPostMessageChannel).not.toHaveBeenCalled();
	});

	it('closes the window when the transaction cannot be serialized', async () => {
		const instance = wallet();
		await expect(
			instance.features['sui:signAndExecuteTransaction'].signAndExecuteTransaction({
				transaction: {
					toJSON: async () => {
						throw new Error('unresolved input');
					},
				},
				account: instance.accounts[0],
				chain: 'sui:testnet',
			}),
		).rejects.toThrow('unresolved input');
		expect(channel.close).toHaveBeenCalledTimes(1);
		expect(channel.send).not.toHaveBeenCalled();
	});

	it('refuses a status URL weaker than the Pods origin', async () => {
		const instance = wallet();
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		channel.send.mockResolvedValue({
			type: 'sign-and-execute-transaction-proposed',
			digest: DIGEST,
			statusUrl: 'http://api.test/s',
		});
		await expect(
			instance.features['sui:signAndExecuteTransaction'].signAndExecuteTransaction({
				transaction,
				account: instance.accounts[0],
				chain: 'sui:testnet',
			}),
		).rejects.toThrow('status URL');
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('returns a transaction the window executed itself', async () => {
		const instance = wallet();
		channel.send.mockResolvedValue({
			type: 'sign-and-execute-transaction',
			digest: DIGEST,
			bytes: 'b',
			signature: 's',
			effects: 'e',
		});
		await expect(
			instance.features['sui:signAndExecuteTransaction'].signAndExecuteTransaction({
				transaction,
				account: instance.accounts[0],
				chain: 'sui:testnet',
			}),
		).resolves.toEqual({ digest: DIGEST, bytes: 'b', signature: 's', effects: 'e' });
	});
});
