// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const registry = vi.hoisted(() => ({ get: vi.fn(), register: vi.fn(), on: vi.fn() }));
vi.mock('@mysten/wallet-standard', async (original) => ({
	...(await original<typeof import('@mysten/wallet-standard')>()),
	getWallets: () => registry,
}));

import { PodsWallet, registerPodsWallet } from './index.js';

let browser: EventTarget;
const unregisterWallet = vi.fn();
const readSession = vi.fn(() => null);

beforeEach(() => {
	vi.clearAllMocks();
	browser = new EventTarget();
	vi.stubGlobal('window', browser);
	vi.stubGlobal('localStorage', { getItem: readSession });
	vi.stubGlobal('fetch', vi.fn());
	registry.get.mockReturnValue([]);
	registry.register.mockReturnValue(unregisterWallet);
});
afterEach(() => vi.unstubAllGlobals());

function storageChanged() {
	browser.dispatchEvent(
		Object.assign(new Event('storage'), { key: 'pods:session', storageArea: localStorage }),
	);
}

it('registers a Sui Pods wallet with the wallet standard', () => {
	const result = registerPodsWallet('dapp');
	expect(result.wallet).toBeInstanceOf(PodsWallet);
	expect(registry.register).toHaveBeenCalledTimes(1);
	expect(registry.register).toHaveBeenCalledWith(result.wallet);
	expect(result.wallet.name).toBe('Sui Pods');
	// No metadata fetch, no extension check:
	expect(fetch).not.toHaveBeenCalled();
	expect(registry.on).not.toHaveBeenCalled();
});

it('unregister is idempotent and releases the storage listener', () => {
	const result = registerPodsWallet('dapp');
	const changed = vi.fn();
	result.wallet.features['standard:events'].on('change', changed);
	storageChanged();
	expect(changed).toHaveBeenCalledTimes(1);
	changed.mockClear();

	result.unregister();
	result.unregister();

	readSession.mockClear();
	storageChanged();
	expect(readSession).not.toHaveBeenCalled();
	expect(changed).not.toHaveBeenCalled();
	expect(unregisterWallet).toHaveBeenCalledTimes(1);
});
