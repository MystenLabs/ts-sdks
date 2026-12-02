// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

/**
 * The name a web wallet shows for the app when none is configured: the page's
 * `<meta name="application-name">`, or its title. Empty outside a browser.
 */
export function getDefaultAppName() {
	if (typeof document === 'undefined') return '';
	const appNameElement = document.querySelector<HTMLMetaElement>(`meta[name="application-name"]`);
	return appNameElement?.content || document.title;
}
