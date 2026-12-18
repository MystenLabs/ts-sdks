// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { useCurrentAccount, useCurrentWallet, useDAppKit } from '@mysten/dapp-kit-react';
import { ConnectButton } from '@mysten/dapp-kit-react/ui';
import { Transaction } from '@mysten/sui/transactions';
import { useState } from 'react';

type Status =
	| { kind: 'idle' }
	| { kind: 'waiting'; since: number }
	| { kind: 'done'; digest: string; ok: boolean; error?: string }
	| { kind: 'failed'; message: string };

/** Sends a little SUI from the connected account, then waits for the wallet's answer. */
function App() {
	const dAppKit = useDAppKit();
	const wallet = useCurrentWallet();
	const account = useCurrentAccount();
	const [recipient, setRecipient] = useState('');
	const [mist, setMist] = useState('1000000');
	const [status, setStatus] = useState<Status>({ kind: 'idle' });

	const send = async () => {
		if (!account) return;
		const tx = new Transaction();
		const [coin] = tx.splitCoins(tx.gas, [BigInt(mist)]);
		tx.transferObjects([coin], recipient || account.address);
		setStatus({ kind: 'waiting', since: Date.now() });
		try {
			const result = await dAppKit.signAndExecuteTransaction({ transaction: tx });
			const executed =
				result.$kind === 'Transaction' ? result.Transaction : result.FailedTransaction;
			setStatus({
				kind: 'done',
				digest: executed.digest,
				ok: result.$kind === 'Transaction',
				error: result.$kind === 'FailedTransaction' ? JSON.stringify(executed.status) : undefined,
			});
		} catch (error) {
			setStatus({
				kind: 'failed',
				message: error instanceof Error ? error.message : String(error),
			});
		}
	};

	return (
		<main
			style={{
				fontFamily: 'system-ui',
				maxWidth: 640,
				margin: '40px auto',
				display: 'grid',
				gap: 16,
			}}
		>
			<h1>Pods E2E dApp</h1>
			<ConnectButton />
			{account && (
				<section data-testid="account" style={{ display: 'grid', gap: 8 }}>
					<div>
						Wallet: <b data-testid="wallet-name">{wallet?.name}</b>
					</div>
					<div>
						Account: <b>{account.label ?? 'No label'}</b>{' '}
						<code data-testid="account-address">{account.address}</code>
					</div>
					<div data-testid="account-features">Features: {account.features.join(', ')}</div>
					<label>
						Recipient (defaults to the account itself)
						<input
							value={recipient}
							onChange={(e) => setRecipient(e.target.value)}
							style={{ width: '100%' }}
						/>
					</label>
					<label>
						Amount (MIST)
						<input value={mist} onChange={(e) => setMist(e.target.value)} />
					</label>
					<button data-testid="send" onClick={send} disabled={status.kind === 'waiting'}>
						Send with signAndExecuteTransaction
					</button>
				</section>
			)}
			<output data-testid="status" data-kind={status.kind}>
				{status.kind === 'waiting' &&
					'Waiting for the wallet… (a pod answers once its signers approve and someone runs it)'}
				{status.kind === 'done' &&
					`${status.ok ? 'Executed' : 'Executed and failed'}: ${status.digest}${status.error ? ` ${status.error}` : ''}`}
				{status.kind === 'failed' && `Rejected: ${status.message}`}
			</output>
		</main>
	);
}

export default App;
