import { execFileSync } from 'node:child_process';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

// Bundling removes package boundaries, so runtime tracing alone misses licences.
// Include installed build dependencies too; these are notices, never executable tools.
async function packageNotices() {
  const packages = Object.values(JSON.parse(execFileSync('pnpm', ['licenses', 'list', '--json'], {
    encoding: 'utf8', maxBuffer: 4 * 1024 * 1024
  }))).flat().sort((a, b) => `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`));
  const sections = ['Third-party notices for Noat\nIncludes bundled runtime libraries and build-tool notices.\nAsset and font notices are in the adjacent files.'];
  for (const pkg of packages) {
    const files = await readdir(pkg.path);
    const notices = files.filter(name => /^(?:licen[cs]e|copying|notice|copyright)(?:[.-]|$)/i.test(name));
    const texts = await Promise.all(notices.map(name => readFile(join(pkg.path, name), 'utf8')));
    // These runtime packages omit their upstream licence from their npm tarball.
    if (pkg.name === 'sirv' || pkg.name === '@polka/url') {
      texts.push(await readFile(resolve('static/licenses/lukeed-server-MIT.txt'), 'utf8'));
    }
    if (!texts.length) {
      const readme = files.find(name => /^readme(?:\.|$)/i.test(name));
      if (readme) texts.push(await readFile(join(pkg.path, readme), 'utf8'));
    }
    // Do not copy pnpm's absolute paths or local configuration into the artifact.
    sections.push(`${pkg.name}@${pkg.version}\nLicence: ${pkg.license}\n${texts.join('\n\n')}`);
  }
  for (const required of ['svelte', '@sveltejs/kit', 'idb-keyval', 'uplot']) {
    if (!packages.some(pkg => pkg.name === required)) throw new Error(`Missing licence inventory: ${required}`);
  }
  // Generate before Vite records its static-asset manifest, so the notice is
  // both shipped in the image and served at the documented public URL.
  const directory = resolve('static/licenses');
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'dependencies.txt'), sections.join('\n\n' + '='.repeat(72) + '\n\n') + '\n');
}

await packageNotices();
