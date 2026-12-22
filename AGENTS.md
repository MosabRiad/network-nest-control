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
- Hold local records in the React context store (`store.tsx`) until the VPS API is connected; keep UI wording free of demo/preview labels per user preference, and disclose in chat what still requires the VPS backend.
- Keep everything the VPS needs (install/update scripts, Caddy, systemd, VPN and database files, Arabic guide) in `deploy/`; the site is built there with `NITRO_PRESET=node-server` and reads the request host to pick a network's login page, so the proxy must pass `Host` unchanged.
- One IPsec key for the whole L2TP server (MikroTik IKEv1 cannot pick a per-router key for routers without a fixed public address) and SSTP off port 443 (the website owns it); per-router secrets are the tunnel account, RADIUS secret and API account.
- Do not wire Lovable Cloud: the user deploys everything on their own VPS with separate platform and RADIUS PostgreSQL databases.
