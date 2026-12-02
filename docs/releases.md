# Installing and upgrading releases

Each stable release includes source archives, release notes, `compose.image.yaml`, `.env.example` and a container manifest.
The container image is `ghcr.io/alilinen/noat:VERSION` for Linux AMD64 and ARM64. Use an explicit version for controlled
upgrades; `latest` follows the newest successfully published stable version. Development builds are not published as releases.

## First installation

Download `compose.image.yaml` and `.env.example` from the same [GitHub release](https://github.com/alilinen/noat/releases).
Keep them in a dedicated directory. GitHub saves the template download as `default.env.example`; rename it to `.env`,
restrict its permissions and set `ORIGIN` to your URL.
Daily reference data works without keys. Optional providers need your own credentials in `.env` at runtime.

```sh
chmod 600 .env
docker compose -f compose.image.yaml pull
docker compose -f compose.image.yaml up -d
```

Open `http://localhost:3000`. For a different host or HTTPS reverse proxy, follow the [hosting guide](hosting.md).
The default host binding is loopback-only. The database lives in the named `noat-data` volume, not the image.

## Upgrade

1. Read the target release notes, especially migration requirements.
2. Stop Noat and back up the complete data volume using the [hosting guide](hosting.md). Keep your `.env` private.
3. Set `NOAT_VERSION` in `.env` to the target version, without the `v` prefix, then run the commands below.
4. Confirm health and your saved data before removing the backup.

```sh
docker compose -f compose.image.yaml pull
docker compose -f compose.image.yaml up -d
docker compose -f compose.image.yaml ps
```

Keep the same directory and Compose project name when switching from `compose.yaml` to `compose.image.yaml`, so the
existing volume is reused. If you previously set `-p`, keep using that value. Never use `down --volumes` during an upgrade.
SQLite migrations run automatically. If a future release changes the schema, follow its rollback instructions; changing
only the image version may not undo a migration. This release adds no database migration.

Bulk history imports remain an optional source-built maintenance image; see the [history instructions](../README.md#history).
Your browser keeps personal preferences and cached conversions independently of the server image.

## Release integrity

Releases are produced from the public Git history, checked before image publication, and built separately on native AMD64
and ARM64 runners. The image manifest attached to the release records the architecture digests. Images include build
provenance and an SBOM. For an immutable installation, pin an image digest instead of a mutable tag.

Provider credentials, databases and local environment files are excluded from image builds and source releases. The
release workflow uses temporary repository credentials and does not require provider keys. A passing scan reports known
issues at build time; it is not a guarantee against future vulnerabilities.
