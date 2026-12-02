# Build dependency compatibility

`@vercel/nft` uses `@mapbox/node-pre-gyp` while tracing the files required by the Docker runtime. The latest stable helper, 2.0.3, still selects tar 7, which has known extraction and denial-of-service advisories. Upgrading NFT alone does not remove that dependency.

The version-scoped pnpm override selects tar **8.0.5** only for `@mapbox/node-pre-gyp@2.0.3`. The accompanying patch adapts its installer and packager to tar 8's promise API and `extract({ input })`. It preserves the helper's callback interface and waits for extraction to finish before reporting success. Its existing file-based `testpackage` extraction already uses promises and needs no change.

This is a build dependency, not part of Noat's shipped runtime. No audit findings are suppressed. The normal test suite checks archive creation, local and HTTP extraction, authenticated stream extraction, error callbacks and complete output at callback time. Docker copies this directory before installing dependencies, and pnpm verifies the patch through the lockfile.

Remove the override and patch together when an upstream NFT/helper combination supports a patched tar release without adaptation. Rerun the dependency audit, compatibility tests, production build and both runtime/history-tool packaging checks before removal.

- [tar 8 migration and security fixes](https://github.com/isaacs/node-tar/releases/tag/v8.0.0)
- [tar 8.0.5 release](https://github.com/isaacs/node-tar/releases/tag/v8.0.5)
- [node-pre-gyp 2.0.3 installer](https://github.com/mapbox/node-pre-gyp/blob/v2.0.3/lib/install.js)
- [pnpm patches](https://pnpm.io/8.x/cli/patch)
