# Self-host ALFRED on Cloudflare Pages + D1

This guide is for a personal fork. Use your own Cloudflare account, D1 database, domain, OAuth applications and provider credentials. **Never point a fork at the maintainer's production database or reuse production secrets.**

## Requirements

- Node.js 22+
- A Cloudflare account
- GitHub account and a fork/clone of ALFRED
- API keys only for the providers you intend to use

## 1. Install and authenticate

```bash
git clone https://github.com/<your-account>/ALFRED.git
cd ALFRED
npm install
npx wrangler login
```

## 2. Create your own D1 database

```bash
npx wrangler d1 create alfred-db-yourname
```

Cloudflare prints a database ID. In your fork's `wrangler.toml`, replace `database_name` and `database_id` with the database you just created. Preserve the binding name `DB` and migrations directory:

```toml
[[d1_databases]]
binding = "DB"
database_name = "alfred-db-yourname"
database_id = "<YOUR_NEW_D1_DATABASE_ID>"
migrations_dir = "migrations"
```

Apply migrations to your own remote database:

```bash
npx wrangler d1 migrations apply alfred-db-yourname --remote
```

For local development, use `--local` instead of `--remote`. Do not apply migrations to the maintainer's database.

## 3. Configure Pages and bindings

Create a Pages project in the Cloudflare dashboard and connect your fork. The Pages build output directory is `public`; the Functions directory remains `functions/` at the repository root.

Configure these bindings for the Pages project:
- D1 database binding named `DB`, pointing to your database.
- Workers AI binding named `AI` if you want the Workers AI provider.

The repository's `wrangler.toml` is also used by Wrangler for local development and deploy commands. Make sure it references your database before running those commands.

## 4. Configure secrets and external services

Set secrets in **Workers & Pages → your Pages project → Settings → Variables and Secrets**. Add only credentials you own and need.

Provider environment keys supported by the server router:
- `GEMINI_API_KEY`
- `GROQ_API_KEY`
- `OPENROUTER_API_KEY`
- `COHERE_API_KEY`
- `MINIMAX_API_KEY`
- `OMNIROUTE_API_KEY` (optional gateway)

Users can instead configure their own supported BYOK keys in the browser vault. Server environment keys are fallback credentials, not a reason to share a project owner's account.

Authentication, OAuth, Turnstile and optional integrations have additional environment variables. Inspect the corresponding handlers under `functions/` and configure only the integrations you enable. Create your own OAuth applications and Turnstile widget; never copy the maintainer's client secrets or site secrets.

For local development, use a private `.dev.vars` file. It is ignored by Git. Never commit `.dev.vars`, `.env`, provider keys, OAuth secrets, cookies or database exports.

## 5. Run locally and deploy

```bash
npm test
npm run benchmark
npm run dev
```

When ready, create your Pages project and deploy:

```bash
npx wrangler pages project create <your-pages-project>
npx wrangler pages deploy public --project-name=<your-pages-project>
```

Set your custom domain in the Cloudflare Pages dashboard. Verify authentication, D1 user isolation, provider requests, rate limits, task approvals and BYOK on a dedicated test account before using the instance.

## 6. Operational notes

- The hosted ALFRED service and its database are separate from your fork.
- D1 database IDs are identifiers, not credentials; nevertheless, replace the checked-in production ID in your fork so deployments bind to your own database.
- Cloudflare Workers AI availability, provider pricing, model names and quotas can change.
- The BYOK proxy receives credentials in memory for forwarding. It is not zero-knowledge against your Pages deployment.
- Back up your own database and keep secrets in Cloudflare's secret store.
