<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project architecture
- Keep the Arabic management UI in `src/components/dashboard` with distinct TanStack leaf routes; shared presentation prevents divergence between administration and network-owner views.
- Keep business rules (RADIUS stop conditions, server limits, MikroTik script generation) as pure functions in `src/components/dashboard/rules.ts` with tests in `src/test`; pages only render their results, so the same rules can move to the VPS API unchanged.
- Pages read and change records only through the React context store (`store.tsx`); when `PLATFORM_DATABASE_URL` is set it saves each change through `src/lib/platform.functions.ts` into platform_db (postgres.js in `*.server.ts`, one lazy pool), otherwise it keeps in-tab records so the Lovable preview works without the VPS. Keep UI wording free of demo/preview labels per user preference, and disclose in chat what still requires the VPS.
- Sign-in is an encrypted cookie session checked inside every server function (`auth.server.ts`); the administration signs in only on its own `admin` subdomain, a manager only on his network's subdomain, and the main domain has no sign-in at all (one address per audience prevents wrong-page logins). A session lasts one idle hour (`SESSION_IDLE_MINUTES`): the server slides it on each request and the panel shell signs out from the browser's last-activity stamp. Which page a visitor may open is the pure rule `accessRedirect` in `rules.ts`, run from the root route, so `/` stays the public introduction page and the administration home is `/dashboard`.
- Keep everything the VPS needs (install/update scripts, Caddy, systemd, VPN and database files, Arabic guide) in `deploy/`; the site is built there with `NITRO_PRESET=node-server` and reads the request host to pick a network's login page, so the proxy must pass `Host` unchanged.
- One IPsec key for the whole L2TP server (MikroTik IKEv1 cannot pick a per-router key for routers without a fixed public address) and SSTP off port 443 (the website owns it); per-router secrets are the tunnel account, RADIUS secret and API account.
- A network's packages and subscribers are records in platform_db (`subscribers.server.ts`); every change rewrites that subscriber's radcheck/radreply rows in radius_db from the pure rule `radiusRows`, and a change to the network's account or routers rewrites all of its subscribers, so FreeRADIUS never needs custom queries and a subscriber never logs in through another network's router.
- A card is a `subscribers` row with a `batch_id` (`card_batches`), so RADIUS sync, suspension and usage need no second path; the server draws card usernames because only it sees every network's accounts.
- A card design is a `card_designs` row whose picture is a `bytea` served by `/api/design-image/$id` (session-checked), never sent with the page records; one drawing component (`card-design.tsx`, sized by container units) serves list, editor and print, so the sheet always matches the preview.
- Do not wire Lovable Cloud: the user deploys everything on their own VPS with separate platform and RADIUS PostgreSQL databases.
- VPS process calls stay in `routers.server.ts`; never claim ICMP success is authenticated API access. Use the root-owned validated `karty-router-state` sudo helper for only one tunnel IP, retaining credentials privately while disabled, so the website never gets general root access.
- A router's secrets live in `server_credentials` (platform_db), drawn once and returned only by the admin-only `getServerCredentials`, never with page records; the script and the VPS command read the same row, and `karty-add-router` replaces the address's old account, so the two sides cannot drift apart.
- An account's end (`expiresAt`) is text: a day it works through or an exact UTC minute/second; `rules.ts` judges it and `radiusExpiration` writes it in the FreeRADIUS server's own clock, so a minute-long validity is exact everywhere. Durations are stored in minutes.
- Card PDFs are drawn in the browser (`card-pdf.ts` on canvas, wrapped by the pure `pdf.ts`), with no PDF library and no server rendering: the browser already shapes Arabic and holds the design's picture.
- Ending a session is a RADIUS Disconnect-Request sent with `radclient` from `routers.server.ts`, the router's secret passed through a private temporary file; pages only call the store.

- First-use validity is stamped by the radacct trigger in radius_db; retain its row until account deletion and use its authoritative start/end under row locks during every sync, so package edits and concurrent requests cannot reset activation.
- Backup RPCs carry JSON strings rather than unknown row arrays; database export uses a repeatable-read transaction and restoration validates all tables before replacing them, so serialization and partial files cannot silently lose records.
- An account allowed on several routers is limited by a `radusergroup` membership whose `radgroupcheck` rows refuse every other router (`routerGroup` in `rules.ts`), never by a pattern in `radcheck`: rlm_sql parses a NAS-IP-Address value as an address and fails the whole account on a regex.
- FreeRADIUS's own configuration is written and verified by `deploy/scripts/karty-radius-setup` (run by `install.sh`), not by hand: a partial `sql` module or a missing `noresetcounter` loads silently and then refuses every account.

- Idle disconnect is a network-owner policy on `managers.idle_minutes`, synchronized for every account; keep observed device MAC separate from the authentication lock so reading usage never restricts an ordinary account.
- A session's length comes from FreeRADIUS itself (`reply_name = Session-Timeout` on `noresetcounter`, capped by `expiration`), never from a panel job: the panel may be closed when an account runs out. Every account also carries `Acct-Interim-Interval`, and `sessionStale` closes sessions whose router stopped reporting.
- An account ends at its validity or when its time is used up (`timeUp`, derived in the store and on the server from the package); states never read the package elsewhere. A plan's limit counts accounts connected now.
- Package speeds stay Mbps in records (a fraction allowed) and are shown and sent to the router in kilobits (`speedKbps`), so old packages need no conversion.
