// Fails when the build tools pinned in the release workflows don't match the versions the workspace
// builds with in pnpm-lock.yaml. The release job installs its pins without the lockfile, so they
// stay explicit and are updated by hand alongside the lockfile.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const workflowsDir = join(import.meta.dirname, '..', 'workflows');

const pins = [];
for (const file of readdirSync(workflowsDir).filter((f) => f.endsWith('.yml'))) {
	const source = readFileSync(join(workflowsDir, file), 'utf8');
	const lists = [
		// Default of the `tools` input in _release-package.yml.
		...source.matchAll(/^ {6}tools:\n(?: {8}.*\n)*? {8}default: '([^']*)'/gm),
		// `tools` / `extra_tools` passed by callers.
		...source.matchAll(/^ {6}(?:extra_)?tools: '([^']*)'/gm),
	];
	for (const [, list] of lists) {
		for (const spec of list.split(/\s+/).filter(Boolean)) {
			const at = spec.lastIndexOf('@');
			pins.push({ file, spec, name: spec.slice(0, at), version: spec.slice(at + 1) });
		}
	}
}

const projects = JSON.parse(
	execFileSync('pnpm', ['ls', '-r', '--lockfile-only', '--depth', '0', '--json'], {
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
	}),
);
const lockVersions = new Map();
for (const project of projects) {
	for (const deps of [
		project.dependencies,
		project.devDependencies,
		project.optionalDependencies,
	]) {
		for (const [name, dep] of Object.entries(deps ?? {})) {
			// Skip aliases such as `typescript: npm:@typescript/typescript6@…`.
			if (dep.from !== name) continue;
			if (!lockVersions.has(name)) lockVersions.set(name, new Set());
			lockVersions.get(name).add(dep.version);
		}
	}
}

const errors = [];
for (const { file, spec, name, version } of pins) {
	const versions = [...(lockVersions.get(name) ?? [])];
	if (versions.length !== 1 || versions[0] !== version) {
		errors.push(
			`${file}: ${spec} does not match pnpm-lock.yaml (${versions.length ? versions.join(', ') : 'not found'})`,
		);
	}
}

if (pins.length === 0) errors.push('no release tool pins found in .github/workflows');

if (errors.length) {
	console.error(errors.join('\n'));
	process.exit(1);
}
console.log(`${pins.length} release tool pins match pnpm-lock.yaml`);
