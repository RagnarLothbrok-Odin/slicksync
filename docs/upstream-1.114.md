# Upgrading the fork through upstream v1.114.0

## Before merging

No new API key, OAuth registration, GitHub Actions secret, variable or database operation is required to merge. Keep the fork's `.env.example` as your reference. Keep the existing private or public instance mode. Use the checks below in staging before deploying.

## Before deploying

Both Compose files load the untracked `.env` beside the Compose file. For other installations, put runtime values in the server environment. Keep secrets out of client builds and version control.

- **Access to port 3000.** Both files now publish on loopback by default. Leave `SLICKSYNC_BIND` unset for a same-host proxy. For direct LAN clients or a proxy on another machine, set it to the host's LAN address from its network settings before recreating the container. Use `0.0.0.0` only if you intend to listen on all interfaces and have restricted ingress. A proxy on the same Docker network can use the service on port 3000. Set `TRUST_CLOUDFLARE=true` only if Cloudflare proxies traffic and clients cannot reach the origin directly.
- **Backups.** Take an independent, restorable database and data-volume backup. Keep the existing `/app/data` mount, `ENCRYPTION_KEY` or private installation's `data/server_secret.key`, and `JWT_SECRET`. Keep the matching key available separately for each backup generation. Do not rotate keys during the upgrade.
- **Vault exports.** Snapshots now use AES-256-GCM. By default the existing installation key is enough. For independent recovery, generate a long random `VAULT_BACKUP_PASSPHRASE` with a password manager before the first new snapshot and store it separately. Leave `VAULT_BACKUP_PLAINTEXT` unset and keep `VAULT_BACKUP_INTERVAL_HOURS` (default 24). Update any plaintext importer before the next snapshot. Pipe the output of `bun scripts/vault-backup-decrypt.js data/backup/vault/latest.json` directly into the trusted importer with the matching key available. Its output contains credentials. Never send it to a terminal or logs.
- **Retention.** Public mode removes read notifications over 90 days old daily. If your policy differs, set `NOTIFICATION_KEEP_DAYS` to the desired day count before first boot or use 0 to disable trimming. Private mode uses Settings.
- **Private SQLite.** Keep `SLICKSYNC_PRIVATE_USERNAME` and `SLICKSYNC_PRIVATE_PASSWORD`. Verify the volume is writable and has free space. Startup can recover from full-data backups and attempts a pre-change SQLite copy (three retained) before Prisma schema push with `--accept-data-loss`. A failed copy can leave startup running. Verify the independent backup first and check integrity and row counts after boot.
- **Public PostgreSQL.** Keep `POSTGRES_PASSWORD` and the corresponding `DATABASE_URL` (Compose supplies the URL). Rehearse on a disposable PostgreSQL 16 database at the fork schema. Startup attempts `prisma migrate deploy` followed by `scripts/safe-db-push.js`. Check migration status, logs and schema drift even if the app starts. Resolve failures and review any skipped SQL before promotion. Never force a destructive push. Roll back with the previous image and matching database, volume and key backups.

The nine added [migrations](../prisma/migrations) cover person push labels, personal home arrangement, watched time snapshots, active watch sessions, account indexes, bell state, superadmin alerts, Vault renewal and invitation auto-approval. Verify existing push labels are preserved. Also check fork-specific sync logs, resume dismissals, profiles and Vault access history after schema reconciliation.

## Existing and optional settings

Keep `PUBLIC_APP_URL` at the external HTTPS origin. No redirect changes are needed for an unchanged origin. If setting up isolated test accounts, register the following paths under the staging origin and put credentials issued by each provider's app console in the server environment.

| Provider | Existing server configuration | Registered path |
| --- | --- | --- |
| Public OIDC | Identity provider issuer and web app credentials in `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` and full callback URL in `OIDC_REDIRECT_URI` | `/api/auth/oidc/callback` |
| Trakt | Developer app `TRAKT_TRACKING_CLIENT_ID` with PKCE | `/user/settings/tracking/callback` |
| Simkl | Server app with AUTH V2, `SIMKL_TRACKING_CLIENT_ID` and `SIMKL_TRACKING_CLIENT_SECRET` | `/user/settings/tracking/simkl/callback` |
| MDBList | Confidential app `MDBLIST_TRACKING_CLIENT_ID` and `MDBLIST_TRACKING_CLIENT_SECRET` | `/user/settings/tracking/mdblist/callback` |

Keep separate catalog and poster settings unchanged, including `TRAKT_CLIENT_ID`, `TRAKT_CLIENT_SECRET`, `SIMKL_CLIENT_ID`, `MDBLIST_API_KEY`, `TMDB_API_KEY`, `OMDB_API_KEY` and `RPDB_API_KEY`. Public superadmin alerts are optional. Keep the existing `SUPERADMIN_PASSWORD`. If enabling notifications, create a Discord webhook in the destination channel's Integrations settings, save its URL as `SUPERADMIN_NOTIFY_WEBHOOK_URL` and select alerts in the superadmin panel.

Leave these optional tuning values unset unless the installation needs a different limit, path or timing.

| Server setting | Default |
| --- | --- |
| `LINK_RATE_LIMIT_MAX_REQUESTS`, `LINK_RATE_LIMIT_WINDOW_MS` | 6000 requests per 300000 ms |
| `MAX_UNPACKED_BYTES` | 104857600 |
| `PERSON_FACTS_CACHE_FILE` | `data/cache/person-facts.json` |
| `SLICKSYNC_DATA_DIR` | `/app/data` |
| `SLICKSYNC_FREEZE_SECONDS`, `SLICKSYNC_BOOT_GRACE_SECONDS` | 300 and 900 seconds |
| `SLICKSYNC_TICK_SECONDS`, `SLICKSYNC_PROBE_EVERY` | 5 and 15 |

## CI and staging checks

Checks use the frozen Bun workspace, generate the SQLite client, run tests, build and lint. Dependency audit runs manually or Mondays at 06:17 UTC if Actions is enabled. Release publication uses GitHub's built-in `GITHUB_TOKEN` with package write permission and the supplied `GITHUB_REF_NAME`. No custom token or Docker Hub credentials are needed. A published release triggers GHCR builds for both modes. For a manual public image build use the `INSTANCE=public` build argument. The default is private.

Use synthetic data and test-only accounts for these remaining acceptance checks.

1. Boot each container mode. Check proxy access, backup recovery, Vault decryption and watchdog recovery after a simulated stall. Confirm that read notification retention leaves unread entries intact.
2. Sign in with OIDC and MFA. Invite test members with approval on and off, expire one, verify reminders, digest timing, push delivery and Discord alerts. Test group limits and a Jellyfin group server.
3. Connect Stremio profiles, Nuvio, AIOStreams Live TV, AIOMetadata devices and Remux. Preview Sync All, run it on a test group, check the Reload All report and compare history, foreign-language titles, playback duration and resume positions with the clients.
4. Authorize each tracker, play, pause, resume and stop a test title. Check calendar, imports, library, sharing and disconnect. Verify device sign-in recovery through Check my setup.
5. Review populated pages in both themes and page designs. Exercise keyboard and TV navigation, touch gestures, offline recovery, undo, effects, search history and back navigation. Confirm arrangements and notification choices survive a reload.
