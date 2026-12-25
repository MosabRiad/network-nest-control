# src/lib

- Deleted accounts lose their `radacct`/`karty_first_use` rows per `managers.purge_history`, and every new account clears leftovers (`clearHistory`): a reused username must never inherit time, usage or first login.
- The cleaner (`cleaner.server.ts`) removes old sessions only where `sessionsCleanable`: time limits and unsaved first logins are counted from `radacct`.
- A network's own backup (`network-backup.server.ts`) is rewritten by the pure `remapNetworkBackup` (own manager, fresh numbers, own routers) and refuses usernames held elsewhere, so a restore cannot touch another network.
- What an owner's activity log shows is `audit_log.details.note`, filtered by `OWNER_ACTIONS` and the network's id; `managers.license_no` is drawn once and never rewritten.
- Database-backed behaviour is tested against local PostgreSQL through `KARTY_TEST_PLATFORM_URL`/`KARTY_TEST_RADIUS_URL` (schema files in `deploy/db`); those tests skip without them.
