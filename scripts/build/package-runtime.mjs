// Copy the server's actual file dependencies, not pnpm's optional build-tool peers.
// Keep the documented maintenance commands and their imports at the same paths.
import { nodeFileTrace } from '@vercel/nft';
import { cp, lstat, mkdir, readFile, readdir, readlink, rm, symlink } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

const historyTools = process.argv.includes('--history-tools');
const root = process.cwd(), output = resolve(historyTools ? '.runtime-history' : '.runtime');
const entries = ['server.mjs', 'scripts/migrate.ts', 'scripts/indices/refresh.ts',
  ...(historyTools ? ['scripts/history/backfill.ts'] : [])];
const { fileList, warnings } = await nodeFileTrace(entries, {
  base: root, exportsOnly: true,
  ignore: ['.data/**', '.env*', '.dev.vars*', '.runtime/**', '.runtime-history/**', 'node_modules/.vite/**'],
  async readFile(path) {
    try {
      const text = await readFile(path, 'utf8');
      return path.endsWith('.ts') && !path.endsWith('.d.ts') ? stripTypeScriptTypes(text) : text;
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') return null;
      throw error;
    }
  }
});
// ws supplies JavaScript implementations for these optional native accelerators.
for (const warning of warnings) {
  if (!/^Failed to resolve dependency "(?:bufferutil|utf-8-validate)":/.test(warning.message)) throw warning;
}

// Tracing can discover paths used at runtime; never package operator data.
function allowed(path) {
  return !isAbsolute(path) && !path.split('/').includes('..')
    && (path === 'package.json' || /^(build|node_modules|src|data|migrations)\//.test(path) || entries.includes(path))
    && !/(^|\/)\.env|(^|\/)\.dev\.vars|\.(?:pem|key|sqlite)(?:$|[.-])/.test(path);
}
for (const path of fileList) if (!allowed(path)) throw new Error(`Unexpected runtime file: ${path}`);

// Retain licences alongside the dependency files that tracing selects.
for (const path of [...fileList]) {
  if (!path.startsWith('node_modules/') || !path.endsWith('/package.json')) continue;
  const directory = dirname(path);
  for (const name of await readdir(directory)) {
    if (/^(?:licen[cs]e|copying|notice)(?:[.-]|$)/i.test(name)) fileList.add(join(directory, name));
  }
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const path of fileList) {
  const target = join(output, path), stat = await lstat(path);
  await mkdir(dirname(target), { recursive: true });
  if (stat.isSymbolicLink()) {
    const link = await readlink(path);
    if (isAbsolute(link) || relative(root, resolve(dirname(path), link)).startsWith('..')) {
      throw new Error(`Runtime symlink leaves project: ${path}`);
    }
    await symlink(link, target);
  } else if (stat.isFile()) await cp(path, target);
}
// Static serving and migration discovery use directory listings, not imports.
for (const directory of ['build', 'migrations']) await cp(directory, join(output, directory), { recursive: true });
await cp('LICENSE', join(output, 'LICENSE'));
console.log(`Packaged ${fileList.size} traced files plus web assets and migrations.`);
