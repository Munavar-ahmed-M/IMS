# GitHub and Vercel deployment guide

This project uses GitHub Actions for continuous integration and Vercel's Git integration for deployment.

## What happens automatically

- Every pull request and push to `main` or `master` runs `.github/workflows/ci.yml`.
- CI installs the locked dependencies, validates Prisma, creates a disposable PostgreSQL database, applies every migration, type-checks, lints, audits production dependencies, builds the application, and runs live security checks.
- A feature branch can receive a Vercel preview deployment.
- A merge into the Vercel production branch starts the production build.
- When `RUN_DATABASE_MIGRATIONS=true` is configured for the Production environment, Vercel applies committed Prisma migrations before publishing the new application version.

CI never connects to the production database. Its PostgreSQL service exists only for the duration of the GitHub job.

The CI lint command temporarily excludes four named legacy files that already contain lint debt: the Parties page, POS page, Products page, and `app/lib/invoice-data.ts`. Every other source file is checked. These exceptions should be removed one at a time as those files are repaired; they are not permission to add new lint failures.

## Step 1: create the GitHub repository

1. Sign in to GitHub and choose **New repository**.
2. Name it `ims`, select **Private**, and do not add a README, `.gitignore`, or license.
3. In a terminal opened at `C:\Users\Munavar_ahmed\Desktop\ims`, repair the local Git working tree first if `git status` does not work.
4. Connect and push the repository:

```powershell
git branch -M main
git remote add origin https://github.com/YOUR_GITHUB_NAME/ims.git
git add .
git commit -m "ci: add GitHub and Vercel pipeline"
git push -u origin main
```

If a remote named `origin` already exists, inspect it with `git remote -v` instead of adding another one. Never add `.env` or `.env.local`; they contain secrets and are ignored by Git.

## Step 2: protect the production branch

In GitHub, open **Settings → Rules → Rulesets → New branch ruleset** and target `main`.

Enable:

- require a pull request before merging;
- require status checks to pass;
- select the `Verify application` check;
- block force pushes and branch deletion.

This is what prevents a failed change from reaching production. Develop features on branches such as `feature/customer-statements`, push them, and merge only after CI passes.

## Step 3: import the repository into Vercel

1. Sign in to Vercel using the same GitHub account.
2. Choose **Add New → Project**.
3. Import the private `ims` GitHub repository.
4. Keep **Framework Preset: Next.js** and **Production Branch: main**.
5. Vercel reads `vercel.json` and uses `npm run vercel-build`.
6. Do not deploy until the environment variables below have been added.

## Step 4: add Vercel environment variables

Open **Project Settings → Environment Variables**. Copy values from the local environment without committing the files.

Required in Production:

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Supabase transaction-pool connection used for normal queries |
| `DIRECT_URL` | Supabase direct or session-mode connection used by Prisma migrations |
| `TRANSACTION_DATABASE_URL` | Session-mode connection used by interactive transactions |
| `AUTH_SECRET` | Long random session-signing secret |
| `AUTH_TRUST_HOST` | Set to `true` on Vercel |
| `APP_URL` | Final HTTPS address, such as `https://ims-example.vercel.app` |
| `WEBAUTHN_ORIGIN` | The same HTTPS origin as `APP_URL` |
| `WEBAUTHN_RP_ID` | Hostname only, such as `ims-example.vercel.app` |
| `WEBAUTHN_RP_NAME` | `Apex Inventory` |
| `MFA_ENCRYPTION_KEY` | Separate long random secret for MFA encryption |
| `RESEND_API_KEY` | Resend API key for verification and password-reset emails |
| `EMAIL_FROM` | Verified sender, such as `Apex Inventory <security@example.com>` |
| `RUN_DATABASE_MIGRATIONS` | Set to `true` for **Production only** |

Optional:

- `SECURITY_WEBHOOK_URL`
- `SECURITY_WEBHOOK_SECRET`

Scope `RUN_DATABASE_MIGRATIONS=true` only to Production. Use a separate staging/Supabase database for Preview deployments before enabling database-backed previews. Never point untrusted pull-request previews at the production database.

After Vercel assigns the permanent project URL or custom domain, update `APP_URL`, `WEBAUTHN_ORIGIN`, and `WEBAUTHN_RP_ID`, then redeploy. Passkeys require the exact HTTPS origin.

## Step 5: first deployment

Choose **Deploy** in Vercel. The build performs these operations in order:

1. install dependencies;
2. generate the Prisma client in Vercel's clean checkout;
3. apply committed Prisma migrations when production migration is enabled;
4. run the Next.js production build;
5. publish only after the build succeeds.

Visit these pages after deployment:

- `/login`
- `/dashboard`
- `/settings`

Create a test invoice, verify authentication email delivery, and register a passkey on the final domain.

## Everyday development workflow

```powershell
git switch -c feature/short-description
# Make and test the change.
git add .
git commit -m "feat: describe the feature"
git push -u origin feature/short-description
```

Open the pull request on GitHub. CI validates it and Vercel can provide a preview. Merge only when the required check is green. Merging into `main` triggers the production deployment automatically.

## Rollback

- For application-only failures, use Vercel's deployment history to promote the last good deployment or revert the Git commit.
- Database migrations must be backward-compatible with the previous application version. Prefer add/backfill/switch/remove over immediately dropping columns.
- Take a database backup before destructive or high-lock migrations.
- Never use `prisma db push` or `prisma migrate dev` against production.

## Important current blocker

The repository has commit history but no GitHub remote. Additionally, `git status` currently reports that it is not in a working tree even though other Git commands can read the repository. Repair that local Git state before committing or pushing this pipeline.
