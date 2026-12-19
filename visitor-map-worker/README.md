# Self-hosted visitor map backend

This Worker records privacy-preserving, approximate visitor locations for the
static GitHub Pages site. It stores no raw IP addresses. A random browser ID is
hashed with a private Worker secret and rotated daily, so one browser is counted
at most once per day. Coordinates are rounded to the nearest 0.5 degree before
storage.

## Retention policy

Visitor history is cumulative from the day the Worker is deployed:

- `locations` stores lifetime totals by approximate location and is never
  automatically deleted.
- `daily_locations` stores daily totals by approximate location and is never
  automatically deleted. This is the long-term historical record.
- `recent_visits` stores the chronological public activity stream. The public
  API returns visits from the rolling last 30 days in newest-first order, while
  older rows remain available for private exports.
- Migration `0004` provides a one-time bridge for pre-stream history by copying
  the available daily/location aggregates into the recent stream. These legacy
  rows retain day-level precision and are not treated as identifiable owner
  visits. New visits continue to be recorded automatically with timestamps.
- `visitor_days` only prevents one anonymous browser from being counted more
  than once per day. These anonymous hashes contain no location or visit count
  and are removed after eight days. Removing them does not remove or change any
  visitor history.

There is no retention limit in the application code for either aggregate table.
Ten or more years of daily aggregates are expected to remain small. The only
ways to lose them are deleting/replacing the database, an unrecovered provider
failure, or exceeding a provider limit. Independent exports are therefore part
of the design, not an optional convenience.

## One-time deployment

1. Create or sign in to a Cloudflare account.
2. In this directory, install Wrangler and sign in:

   ```powershell
   npm.cmd install
   npx.cmd wrangler login
   ```

3. Create the D1 database:

   ```powershell
   npx.cmd wrangler d1 create visitor-map
   ```

4. Copy the returned `database_id` into `wrangler.toml`.
5. Create two secrets with long random values:

   ```powershell
   npx.cmd wrangler secret put HASH_SALT
   npx.cmd wrangler secret put EXPORT_TOKEN
   ```

   To include the current Zhihu follower count in the social total, also create
   an Access Secret in the Zhihu Data Open Platform account for `whileFish`,
   then store it only as a Worker secret:

   ```powershell
   npx.cmd wrangler secret put ZHIHU_ACCESS_SECRET
   ```

   Do not add the Access Secret to this repository or to `wrangler.toml`.

6. Create the tables and deploy:

   ```powershell
   npx.cmd wrangler d1 migrations apply visitor-map --remote
   npm.cmd run deploy
   ```

7. Copy the deployed Worker URL into the `data-endpoint` attribute of the
   visitor map in `01_home.md`. Do not include a trailing slash.

## Social follower refresh

The public `GET /api/social` endpoint only reads the latest cached snapshot and
never contacts social platforms during a page visit. A push to the `main`
branch runs `.github/workflows/refresh-social-stats.yml`. The Worker validates
that workflow's short-lived GitHub token before `POST /api/social/refresh`
updates the seven-platform snapshot. The daily Worker schedule only removes old
anonymous visitor hashes; it does not refresh follower data.

## Backups you control

Export the complete SQLite schema and data regularly:

```powershell
npx.cmd wrangler d1 export visitor-map --remote --output visitor-map-backup.sql
```

Keep dated copies outside this public repository, ideally in encrypted cloud
storage and on an offline drive. D1 also provides Time Travel recovery, but
independent SQL exports make the data portable to another provider.

For long-term preservation, retain at least:

- one monthly SQL export in private storage;
- one annual SQL export on a second provider or offline drive; and
- the most recent JSON aggregate export for easy migration to a different map
  backend.

## Hiding the site owner's browser from recent visits

The public map does not infer ownership from an IP address or location, and it
does not expose an owner control in the interface. On each browser owned by the
site owner, open the following private setup URL once:

```text
https://fangsen9000.github.io/?visitor-map=private
```

The query parameter is removed from the address bar immediately and the
preference is kept in that browser's local storage, so moving or changing
networks does not affect it. Repeat this after changing browsers, devices, or
clearing site data. Hidden visits still increase the lifetime visit total and
location aggregates, but the browser's rows are removed from the public recent
visit stream. To undo the preference, open
`https://fangsen9000.github.io/?visitor-map=public` once.

For a JSON export containing aggregate map history, without anonymous
deduplication hashes, call:

```text
GET https://YOUR_WORKER/api/export
Authorization: Bearer YOUR_EXPORT_TOKEN
```

## Local preview

Apply the migration locally and start the Worker:

```powershell
npm.cmd run db:migrate:local
npm.cmd run dev
```

Cloudflare geolocation fields are only populated in the deployed Workers
runtime, so local requests appear at latitude/longitude `0, 0`.
