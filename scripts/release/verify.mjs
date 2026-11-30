import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', env: { ...process.env, GIT_NO_REPLACE_OBJECTS: '1' } }).trim();
const tag = process.env.RELEASE_TAG ?? '';
if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag)) throw new Error('Use a stable vMAJOR.MINOR.PATCH tag');
if (git('rev-parse', '--is-shallow-repository') !== 'false') throw new Error('Full public history is required');
if (git('rev-list', '--max-parents=0', 'HEAD') !== 'fbddb04beefba68f97b45414bb1612a6d037dbc1') throw new Error('Unexpected public history');
if (git('rev-list', '--min-parents=2', 'HEAD')) throw new Error('Release history must remain linear');
const sha = git('rev-parse', 'HEAD');
if (git('rev-parse', `refs/tags/${tag}^{commit}`) !== sha) throw new Error('Checkout does not match the release tag');
git('merge-base', '--is-ancestor', sha, 'origin/main');
if (JSON.parse(readFileSync('package.json', 'utf8')).version !== tag.slice(1)) throw new Error('Tag and package version differ');
if (git('ls-tree', '-r', '--name-only', 'HEAD').split('\n').some(path => path === '.forgejo' || path.startsWith('.forgejo/'))) throw new Error('Private publication files must not be public');
if (process.env.GH_TOKEN && process.env.GITHUB_REPOSITORY) {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(repo)) throw new Error('Invalid repository');
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, {
    headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: 'application/vnd.github+json' },
    redirect: 'error', signal: AbortSignal.timeout(15000)
  });
  if (response.ok) throw new Error('This release is already published; use a new version instead of rebuilding it');
  if (response.status !== 404) throw new Error(`Release preflight failed (${response.status})`);
}
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tag=${tag}\nversion=${tag.slice(1)}\nsha=${sha}\n`);
console.log(`Verified ${tag} on the clean public history`);
