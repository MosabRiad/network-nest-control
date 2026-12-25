# src/lib

- Deleted accounts lose their `radacct`/`karty_first_use` rows per `managers.purge_history`, and every new account clears leftovers (`clearHistory`): a reused username must never inherit time, usage or first login.
- The cleaner (`cleaner.server.ts`) removes old sessions only where `sessionsCleanable`: time limits and unsaved first logins are counted from `radacct`.
- A network's own backup (`network-backup.server.ts`) is rewritten by the pure `remapNetworkBackup` (own manager, fresh numbers, own routers), so a restore cannot touch another network.
- What an owner's activity log shows is `audit_log.details.note`, filtered by `OWNER_ACTIONS` and the network's id; `managers.license_no` is drawn once and never rewritten.
- Database-backed behaviour is tested against local PostgreSQL through `KARTY_TEST_PLATFORM_URL`/`KARTY_TEST_RADIUS_URL` (schema files in `deploy/db`); those tests skip without them.
- A username is unique inside one network (`subscribers_manager_username_key`). In radius_db the account is `radiusName` (`<manager>/<username>`), always taken from `namer()`; FreeRADIUS finds the manager from the asking router in `karty_nas` (`karty-radius-setup`). Until `namesScoped()` is true (FreeRADIUS note + one-time rename) names stay bare and `heldElsewhere` keeps them unique platform-wide, so an update never cuts live logins.
- A network's activity log keeps `ACTIVITY_KEEP` rows; `readNetworkLog` deletes the older ones.
- The panel reads in three tiers (`LIVE_REFRESH_MS`, `LIST_REFRESH_MS`, `PLATFORM_REFRESH_MS`): open sessions only (`loadLiveSessions`, never writes), the full list, then platform records. Repairs and ended-card deletion are throttled inside `loadNetworkData` and also run from the VPS cron through the token-checked `/api/public/upkeep`: a fast refresh must never scan closed sessions.
- Port forwards and service restarts reach root only through `applyForwards`/`restartUnit` (`routers.server.ts`): the helpers (`karty-port-forward`, `karty-service-restart`) take no address or port from the site, re-read and re-check `port_forwards` themselves and cannot stop a service. `forwards.server.ts` holds the admin check and the log.
