// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect } from 'vitest';
import { setDefaultUnitTestEnvWithUnmockedStores } from '../unit-test-utils.js';
import { createMockAccount } from '../../mocks/mock-account.js';
import type { MockWalletOptions } from '../../mocks/mock-wallet.js';
import {
	StandardConnect,
	SuiSignAndExecuteTransaction,
	SuiSignAndExecuteTransactionBlock,
	SuiSignTransaction,
	SuiSignTransactionBlock,
} from '@mysten/wallet-standard';
import { excludeUiWalletsByName } from '../../test-utils.js';

describe('[Unit] $compatibleWallets', () => {
	test('Regular Sui wallets are compatible', () => {
		const { stores, uiWallets } = setDefaultUnitTestEnvWithUnmockedStores({
			additionalWallets: [
				{
					name: 'Additional Mock Wallet 1',
					accounts: [createMockAccount({ chains: ['sui:testnet', 'sui:localnet'] })],
				},
			],
		});
		stores.$registeredWallets.set(uiWallets);

		const compatibleWallets = stores.$compatibleWallets.get();
		expect(compatibleWallets).toStrictEqual(uiWallets);
	});

	test('Wallets with other chains are not compatible', () => {
		const additionalWallet = {
			name: 'Additional Mock Wallet 1',
			accounts: [createMockAccount({ chains: ['fake:mainnet', 'fake:localnet'] })],
			chains: ['eth:mainnet', 'eth:testnet'],
		} satisfies MockWalletOptions;

		const { stores, uiWallets } = setDefaultUnitTestEnvWithUnmockedStores({
			additionalWallets: [additionalWallet],
		});
		stores.$registeredWallets.set(uiWallets);

		const compatibleWallets = stores.$compatibleWallets.get();
		expect(compatibleWallets).toStrictEqual(
			excludeUiWalletsByName(compatibleWallets, additionalWallet),
		);
	});

	test('Wallet with missing standard features is not compatible', () => {
		const additionalWallet = {
			name: 'Additional Mock Wallet 1',
			skippedFeatures: [StandardConnect],
		} satisfies MockWalletOptions;

		const { stores, uiWallets } = setDefaultUnitTestEnvWithUnmockedStores({
			additionalWallets: [additionalWallet],
		});
		stores.$registeredWallets.set(uiWallets);

		const compatibleWallets = stores.$compatibleWallets.get();
		expect(compatibleWallets).toStrictEqual(
			excludeUiWalletsByName(compatibleWallets, additionalWallet),
		);
	});

	test.each([
		['sui:signAndExecuteTransaction', SuiSignAndExecuteTransaction, '2.0.0'],
		['sui:signAndExecuteTransactionBlock', SuiSignAndExecuteTransactionBlock, '1.0.0'],
	] as const)('Wallet that can only %s is compatible', (_name, featureName, version) => {
		const additionalWallet = {
			name: 'Sign And Execute Only Wallet',
			accounts: [createMockAccount({ features: [featureName] })],
			skippedFeatures: [SuiSignTransaction, SuiSignTransactionBlock],
			addedFeatures: { [featureName]: { version } },
		} satisfies MockWalletOptions;

		const { stores, uiWallets } = setDefaultUnitTestEnvWithUnmockedStores({
			additionalWallets: [additionalWallet],
		});
		stores.$registeredWallets.set(uiWallets);

		const compatibleWallets = stores.$compatibleWallets.get();
		expect(compatibleWallets).toStrictEqual(uiWallets);
		expect(compatibleWallets.map((wallet) => wallet.name)).toContain(additionalWallet.name);
	});

	test('Wallet with no transacting feature is not compatible', () => {
		const additionalWallet = {
			name: 'Additional Mock Wallet 1',
			accounts: [createMockAccount({ chains: ['sui:testnet', 'sui:localnet'] })],
			// The mock wallet offers neither sign-and-execute feature by default.
			skippedFeatures: [SuiSignTransaction, SuiSignTransactionBlock],
			addedFeatures: { 'sui:signPersonalMessage': { version: '1.1.0' } },
		} satisfies MockWalletOptions;

		const { stores, uiWallets } = setDefaultUnitTestEnvWithUnmockedStores({
			additionalWallets: [additionalWallet],
		});
		stores.$registeredWallets.set(uiWallets);

		const compatibleWallets = stores.$compatibleWallets.get();
		expect(compatibleWallets.map((wallet) => wallet.name)).not.toContain(additionalWallet.name);
		expect(compatibleWallets).toStrictEqual(excludeUiWalletsByName(uiWallets, additionalWallet));
	});

	test('No wallets registered', () => {
		const { stores } = setDefaultUnitTestEnvWithUnmockedStores();

		const compatibleWallets = stores.$compatibleWallets.get();
		expect(compatibleWallets).toStrictEqual([]);
	});

	test('Notifies subscribers when registered wallets change', () => {
		const { stores, uiWallets } = setDefaultUnitTestEnvWithUnmockedStores();
		let notificationCount = 0;

		stores.$compatibleWallets.subscribe(() => {
			notificationCount++;
		});
		expect(notificationCount).toBe(1);

		stores.$registeredWallets.set(uiWallets);
		expect(notificationCount).toBe(2);

		// no change
		stores.$registeredWallets.set(uiWallets);
		expect(notificationCount).toBe(2);

		stores.$registeredWallets.set([...uiWallets]);
		expect(notificationCount).toBe(3);
	});
});
