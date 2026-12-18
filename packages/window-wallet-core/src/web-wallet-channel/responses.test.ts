// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { safeParse } from 'valibot';

import { DappPostMessageChannel } from './dapp-post-message-channel.js';
import { Response } from './responses.js';

const WALLET_ORIGIN = 'https://wallet.example';

const proposed = {
	type: 'sign-and-execute-transaction-proposed',
	digest: 'DiGeSt',
	statusUrl: 'https://api.wallet.example/proposals/DiGeSt/execution',
} as const;

const response = (data: unknown, id: string = crypto.randomUUID()) => ({
	id,
	source: 'web-wallet-channel',
	version: '1',
	payload: { type: 'resolve', data },
});

describe('a proposed sign-and-execute answer', () => {
	it('carries the digest and where the dApp follows the transaction', () => {
		const result = safeParse(Response, response(proposed));
		expect(result.success).toBe(true);
		expect(result.output).toMatchObject({ payload: { data: proposed } });
	});

	it.each([
		['without a status URL', { type: proposed.type, digest: proposed.digest }],
		['with a status URL that is not a URL', { ...proposed, statusUrl: 'proposals/DiGeSt' }],
		['without a digest', { type: proposed.type, statusUrl: proposed.statusUrl }],
	])('is refused %s', (_case, data) => {
		expect(safeParse(Response, response(data)).success).toBe(false);
	});
});

describe('DappPostMessageChannel', () => {
	let listeners: ((event: Partial<MessageEvent>) => void)[];
	let popup: { closed: boolean; close: () => void; location: { assign: (url: string) => void } };

	beforeEach(() => {
		vi.useFakeTimers();
		listeners = [];
		popup = { closed: false, close: vi.fn(), location: { assign: vi.fn() } };
		vi.stubGlobal('window', {
			open: () => popup,
			addEventListener: (_type: string, listener: (typeof listeners)[number]) =>
				listeners.push(listener),
			removeEventListener: vi.fn(),
			location: { href: 'https://dapp.example/' },
			screen: { width: 1, height: 1 },
		});
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	/** Sends a sign-and-execute request and returns its answer and the request id the wallet sees. */
	function request() {
		const channel = new DappPostMessageChannel({ appName: 'Example', hostOrigin: WALLET_ORIGIN });
		const answer = channel.send({
			type: 'sign-and-execute-transaction',
			transaction: '{}',
			address: '0x1',
			chain: 'sui:testnet',
			session: 'session',
		});
		const [url] = vi.mocked(popup.location.assign).mock.calls[0];
		const { requestId } = JSON.parse(atob(decodeURIComponent(url.split('#')[1])));
		const post = (origin: string, data: unknown) =>
			listeners.forEach((listener) => listener({ origin, data }));
		return { answer, requestId: requestId as string, post };
	}

	it('resolves a sign-and-execute request with the proposed answer', async () => {
		const { answer, requestId, post } = request();
		post(WALLET_ORIGIN, response(proposed, requestId));
		await expect(answer).resolves.toEqual(proposed);
	});

	it('ignores a proposed answer from another origin', async () => {
		const { answer, requestId, post } = request();
		post('https://evil.example', response(proposed, requestId));
		const pending = Symbol('pending');
		await expect(Promise.race([answer, Promise.resolve(pending)])).resolves.toBe(pending);
	});
});
