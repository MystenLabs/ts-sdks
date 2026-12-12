// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createJwtSession } from '@mysten/window-wallet-core';

const { send, close } = vi.hoisted(() => ({ send: vi.fn(), close: vi.fn() }));
vi.mock('@mysten/window-wallet-core', async (importOriginal) => ({
	...(await importOriginal<typeof import('@mysten/window-wallet-core')>()),
	DappPostMessageChannel: class {
		send = send;
		close = close;
	},
}));

import { PodsWallet } from './index.js';

const key = new Uint8Array(32).fill(1);
const SESSION_KEY = 'pods:session';
const API_URL = 'https://api.pods.test';
const DIGEST = 'Digest111';
const PROPOSED = {
	type: 'sign-and-execute-transaction',
	bytes: 'UFJPUE9TRUQ=',
	signature: '',
	digest: DIGEST,
	effects: '',
};
const EXECUTION = { signature: 'UE9EX1NJRw==', effects: 'RUZGRUNUUw==' };

let storage: Map<string, string>;
let token: string;
let fetchMock: ReturnType<typeof vi.fn>;

function json(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

function proposal(status: string, execution: typeof EXECUTION | null = null) {
	return json({ digest: DIGEST, status, transactionBytes: PROPOSED.bytes, execution });
}

/** Queues fetch outcomes: a `Response`, an `Error` (network failure), or a factory. */
function respond(...outcomes: (Response | Error)[]) {
	for (const outcome of outcomes) {
		if (outcome instanceof Error) fetchMock.mockRejectedValueOnce(outcome);
		else fetchMock.mockResolvedValueOnce(outcome);
	}
}

function wallet() {
	return new PodsWallet({ name: 'dapp', apiUrl: API_URL });
}

function execute(instance: PodsWallet, signal?: AbortSignal) {
	const promise = instance.features['sui:signAndExecuteTransaction'].signAndExecuteTransaction({
		transaction: { toJSON: async () => 'TX_JSON' },
		account: instance.accounts[0],
		chain: 'sui:testnet',
		signal,
	});
	// Avoid unhandled-rejection noise while timers are advanced; assertions still see the rejection.
	promise.catch(() => {});
	return promise;
}

beforeEach(async () => {
	vi.useFakeTimers();
	storage = new Map();
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => storage.get(k) ?? null,
		setItem: (k: string, v: string) => storage.set(k, v),
		removeItem: (k: string) => storage.delete(k),
	});
	fetchMock = vi.fn();
	vi.stubGlobal('fetch', fetchMock);
	token = await createJwtSession(
		{
			accounts: [
				{
					address: '0xpod',
					publicKey: 'AQID',
					label: 'Treasury',
					chains: ['sui:mainnet', 'sui:testnet'],
					features: ['sui:signAndExecuteTransaction'],
				},
			],
		},
		{ secretKey: key, expirationTime: '1h', issuer: 'pods', audience: 'https://dapp.example' },
	);
	storage.set(SESSION_KEY, token);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	send.mockReset();
	close.mockReset();
});

it('sends the stock sign-and-execute request with the stored session', async () => {
	send.mockResolvedValue({ ...PROPOSED, signature: 'SIG', effects: 'EFFECTS' });
	await execute(wallet());
	expect(send).toHaveBeenCalledWith({
		type: 'sign-and-execute-transaction',
		transaction: 'TX_JSON',
		address: '0xpod',
		chain: 'sui:testnet',
		session: token,
	});
});

it('returns a final answer as is, without polling', async () => {
	send.mockResolvedValue({ ...PROPOSED, signature: 'SIG', effects: 'EFFECTS' });
	await expect(execute(wallet())).resolves.toEqual({
		bytes: PROPOSED.bytes,
		signature: 'SIG',
		digest: DIGEST,
		effects: 'EFFECTS',
	});
	expect(fetchMock).not.toHaveBeenCalled();
});

it('rejects without opening a window when there is no session', async () => {
	const instance = wallet();
	storage.clear();
	await expect(execute(instance)).rejects.toThrow('No Sui Pods session');
	expect(send).not.toHaveBeenCalled();
});

it.each(['SUCCESS', 'FAILURE'])(
	'polls a deferred answer until %s and resolves with the execution',
	async (status) => {
		send.mockResolvedValue(PROPOSED);
		respond(proposal('PENDING'), proposal('PENDING'), proposal(status, EXECUTION));
		const result = execute(wallet());

		await vi.advanceTimersByTimeAsync(2000 + 3000 + 4500);

		await expect(result).resolves.toEqual({
			bytes: PROPOSED.bytes,
			signature: EXECUTION.signature,
			digest: DIGEST,
			effects: EXECUTION.effects,
		});
		expect(fetchMock).toHaveBeenCalledTimes(3);
	},
);

it('polls the proposal with the session as a bearer token and no credentials', async () => {
	send.mockResolvedValue(PROPOSED);
	respond(proposal('SUCCESS', EXECUTION));
	const result = execute(wallet());
	await vi.advanceTimersByTimeAsync(2000);
	await result;

	expect(fetchMock).toHaveBeenCalledTimes(1);
	const [url, init] = fetchMock.mock.calls[0];
	expect(url).toBe(`${API_URL}/v1/connect/proposals/${DIGEST}`);
	expect(init).toMatchObject({
		method: 'GET',
		headers: { Authorization: `Bearer ${token}` },
		credentials: 'omit',
	});
});

it('defaults to the production Pods API', async () => {
	send.mockResolvedValue(PROPOSED);
	respond(proposal('SUCCESS', EXECUTION));
	const instance = new PodsWallet({ name: 'dapp' });
	const result = execute(instance);
	await vi.advanceTimersByTimeAsync(2000);
	await result;
	expect(fetchMock.mock.calls[0][0]).toBe(`https://api.suipods.io/v1/connect/proposals/${DIGEST}`);
});

it('rejects when the proposal is cancelled in Sui Pods', async () => {
	send.mockResolvedValue(PROPOSED);
	respond(proposal('CANCELLED'));
	const result = execute(wallet());
	await vi.advanceTimersByTimeAsync(2000);
	await expect(result).rejects.toThrow('The proposal was cancelled in Sui Pods.');
});

it('rejects on 401 and drops the session', async () => {
	send.mockResolvedValue(PROPOSED);
	respond(json({ error: 'expired' }, 401));
	const instance = wallet();
	const change = vi.fn();
	instance.features['standard:events'].on('change', change);
	const result = execute(instance);
	await vi.advanceTimersByTimeAsync(2000);

	await expect(result).rejects.toThrow('session is no longer valid');
	expect(storage.has(SESSION_KEY)).toBe(false);
	expect(instance.accounts).toEqual([]);
	expect(change).toHaveBeenCalledWith({ accounts: [] });
});

it('rejects on 404 with the API error text', async () => {
	send.mockResolvedValue(PROPOSED);
	respond(json({ error: 'Proposal not found' }, 404));
	const result = execute(wallet());
	await vi.advanceTimersByTimeAsync(2000);
	await expect(result).rejects.toThrow('Proposal not found');
	expect(storage.get(SESSION_KEY)).toBe(token);
});

it('rejects on another 4xx with a generic message when the body has no error', async () => {
	send.mockResolvedValue(PROPOSED);
	respond(new Response('nope', { status: 403 }));
	const result = execute(wallet());
	await vi.advanceTimersByTimeAsync(2000);
	await expect(result).rejects.toThrow('HTTP 403');
});

it('retries on 5xx, 429, network errors and executed proposals without an execution yet', async () => {
	send.mockResolvedValue(PROPOSED);
	respond(
		json({ error: 'boom' }, 500),
		new TypeError('Failed to fetch'),
		json({ error: 'slow down' }, 429),
		new Response('bad gateway', { status: 502 }),
		proposal('SUCCESS', null),
		proposal('SUCCESS', EXECUTION),
	);
	const result = execute(wallet());
	await vi.advanceTimersByTimeAsync(60_000);
	await expect(result).resolves.toMatchObject({ effects: EXECUTION.effects });
	expect(fetchMock).toHaveBeenCalledTimes(6);
});

it('backs off from 2s by 1.5x up to a 15s cap', async () => {
	send.mockResolvedValue(PROPOSED);
	const start = Date.now();
	const pollTimes: number[] = [];
	let polls = 0;
	fetchMock.mockImplementation(async () => {
		pollTimes.push(Date.now() - start);
		polls++;
		return polls < 8 ? proposal('PENDING') : proposal('SUCCESS', EXECUTION);
	});
	const result = execute(wallet());
	await vi.advanceTimersByTimeAsync(120_000);
	await result;

	const delays = pollTimes.map((time, index) => time - (pollTimes[index - 1] ?? 0));
	expect(delays).toEqual([2000, 3000, 4500, 6750, 10125, 15000, 15000, 15000]);
});

it('stops waiting and rejects with the reason when the signal aborts', async () => {
	send.mockResolvedValue(PROPOSED);
	fetchMock.mockImplementation(async () => proposal('PENDING'));
	const controller = new AbortController();
	const result = execute(wallet(), controller.signal);
	await vi.advanceTimersByTimeAsync(2000);
	expect(fetchMock).toHaveBeenCalledTimes(1);

	const reason = new Error('user gave up');
	controller.abort(reason);
	await expect(result).rejects.toBe(reason);

	await vi.advanceTimersByTimeAsync(60_000);
	expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('passes the abort signal to the in-flight poll', async () => {
	send.mockResolvedValue(PROPOSED);
	fetchMock.mockImplementation(
		(_url: string, init: RequestInit) =>
			new Promise((_resolve, reject) => {
				init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
			}),
	);
	const controller = new AbortController();
	const result = execute(wallet(), controller.signal);
	await vi.advanceTimersByTimeAsync(2000);
	expect(fetchMock).toHaveBeenCalledTimes(1);

	const reason = new Error('aborted mid-request');
	controller.abort(reason);
	await expect(result).rejects.toBe(reason);
});

it('rejects immediately with an already aborted signal', async () => {
	const reason = new Error('already aborted');
	await expect(execute(wallet(), AbortSignal.abort(reason))).rejects.toBe(reason);
	expect(send).not.toHaveBeenCalled();
});

it('closes the Pods window when the signal aborts before it answers', async () => {
	send.mockReturnValue(new Promise(() => {}));
	const controller = new AbortController();
	const result = execute(wallet(), controller.signal);
	await vi.advanceTimersByTimeAsync(0);
	const reason = new Error('stop');
	controller.abort(reason);
	await expect(result).rejects.toBe(reason);
	expect(close).toHaveBeenCalledTimes(1);
});

it('disconnect aborts a pending wait', async () => {
	send.mockResolvedValue(PROPOSED);
	fetchMock.mockImplementation(async () => proposal('PENDING'));
	const instance = wallet();
	const result = execute(instance);
	await vi.advanceTimersByTimeAsync(2000);
	expect(fetchMock).toHaveBeenCalledTimes(1);

	await instance.features['standard:disconnect'].disconnect();
	await expect(result).rejects.toThrow('disconnected');

	await vi.advanceTimersByTimeAsync(60_000);
	expect(fetchMock).toHaveBeenCalledTimes(1);
	expect(storage.has(SESSION_KEY)).toBe(false);
});
