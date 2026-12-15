# Plan 5b: Plan 5 Review Minors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the five minor findings from the independent review of Plan 5, and record three accepted trade-offs in the README, before Plan 5 is pushed and go-live starts.

**Architecture:** No new behavior. Three small, independent changes on the existing branch `plan-5-aws-deploy-readme`: stricter Terraform tests (plus `.gitignore` entries and an OIDC warning comment), a stronger public-board avatar E2E test, and README edits (explicit Supabase redirect URLs, an OIDC warning, three new "Known trade-offs" entries).

**Tech Stack:** Terraform 1.17 `terraform test` with `mock_provider "aws"` (run through Docker, see Global Constraints), Playwright E2E against local Supabase, Markdown.

**Spec:** `docs/superpowers/specs/2026-12-14-team-kanban-rls-playground-design.md` (unchanged). The source of these tasks is the Plan 5 review, summarized in the Plan 5 plan `docs/superpowers/plans/2026-12-15-plan-5-aws-deploy-readme.md` and in the list below:

1. README: Supabase redirect URLs must be explicit `https://<dist>.cloudfront.net/**`.
2. Terraform tests: assert ListSite/WriteSite resources = bucket ARN and `bucket/*`, trust has exactly 1 statement, error codes `toset([403, 404])`, bucket-policy `Resource`.
3. Comment + README warning: never grant `id-token: write` to `pull_request_target` / `workflow_run` workflows (the trust accepts any workflow running on `main`'s ref).
4. Avatar E2E: assert all 3 placements (`toHaveCount(3)`), wait for comments after reload before the negative check.
5. `.gitignore`: add `crash.log`, `override.tf`, `*_override.tf`.
6. README trade-offs (accepted, documented only): smoke `cron-guard` passes even if the hosted `CRON_SECRET` is unset; avatar URLs act like tracking pixels for anonymous viewers; `DRY_RUN=1` output drops shell quoting.

## Global Constraints

- Work on the existing local branch `plan-5-aws-deploy-readme`; do not push, do not rebase. Another session may also use this repo: run `git log --all --oneline -15` before starting and stop if there are commits you don't expect.
- Terraform is not installed locally. `tf <args>` below means exactly: `docker run --rm -v "$PWD/infra:/infra" -w /infra hashicorp/terraform:1.17 <args>`, run from the repo root (each shell call is fresh, so define `tf() { docker run --rm -v "$PWD/infra:/infra" -w /infra hashicorp/terraform:1.17 "$@"; }` in the same command).
- Do not change any Terraform resource, workflow trigger, or app source file; only tests, comments, `.gitignore` and README.
- All artifacts (code, comments, commits, README) in English. Commit messages use conventional prefixes like the existing history (`test(infra):`, `test(web):`, `docs:`) and end with the `Co-Authored-By` line.
- README must keep passing `node scripts/gen-rls-docs.mjs --check` (run from `web/`: `cd web && node ../scripts/gen-rls-docs.mjs --check`); do not touch the generated RLS table.

## Review Focus

1. **A new Terraform assertion that can never fail** (e.g. comparing a mocked value with itself, or a `toset` on the wrong attribute). Expected: each new assertion fails when the resource is wrong. Pinned by the mutation step in Task 1.
2. **The negative avatar check passing before the data has loaded** (the page shows 0 `img` simply because profiles/comments haven't arrived yet). Expected: the test waits until the owner's name is shown in all 3 places after reload, then asserts 0 images. Pinned by Task 2 Step 1.
3. **The positive avatar check finding only one image** (`.first()` hides a missing placement). Expected: exactly 3 images: card tile, dialog assignee, comment author. Pinned by Task 2 Step 1.
4. **An OAuth/invite sign-in not returning to the deep link** (`LoginPage` sends `redirectTo: window.location.origin + next`). GoTrue already accepts same-host redirects to the Site URL's host, so this is belt and braces. Expected: README tells the operator to add `https://<dist>.cloudfront.net/**`. Checked by the Task 3 grep step.
5. **`.gitignore` hiding a committed Terraform file.** Expected: `git ls-files -ci --exclude-standard` prints nothing after the change. Pinned by Task 1 Step 6.

---

### Task 1: Stricter Terraform tests, OIDC comment, `.gitignore`

**Files:**
- Modify: `infra/tests/site.tftest.hcl`
- Modify: `infra/tests/github_oidc.tftest.hcl`
- Modify: `infra/github_oidc.tf` (comment only)
- Modify: `.gitignore`

**Interfaces:**
- Consumes: existing resources `aws_s3_bucket.site`, `aws_s3_bucket_policy.site`, `aws_cloudfront_distribution.site`, `aws_iam_role.deploy`, `aws_iam_role_policy.deploy` (Sids `ListSite`, `WriteSite`, `InvalidateSite`).
- Produces: nothing other tasks use.

- [ ] **Step 1: Add assertions to `infra/tests/site.tftest.hcl` (run `"site"`)**

Replace the whole existing SPA-fallback assert block (`infra/tests/site.tftest.hcl:16-19`), and add one assert for the bucket policy:

```hcl
  assert {
    condition     = length(aws_cloudfront_distribution.site.custom_error_response) == 2 && toset([for r in aws_cloudfront_distribution.site.custom_error_response : r.error_code]) == toset([403, 404]) && alltrue([for r in aws_cloudfront_distribution.site.custom_error_response : r.response_code == 200 && r.response_page_path == "/index.html"])
    error_message = "SPA fallback for exactly 403 and 404"
  }
  assert {
    condition     = length(jsondecode(aws_s3_bucket_policy.site.policy).Statement) == 1 && jsondecode(aws_s3_bucket_policy.site.policy).Statement[0].Resource == "${aws_s3_bucket.site.arn}/*"
    error_message = "bucket policy grants objects of this bucket only"
  }
```

- [ ] **Step 2: Add assertions to `infra/tests/github_oidc.tftest.hcl` (run `"deploy_role"`)**

```hcl
  assert {
    condition     = length(jsondecode(aws_iam_role.deploy.assume_role_policy).Statement) == 1
    error_message = "trust has exactly one statement"
  }
  assert {
    condition     = [for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement : s if s.Sid == "ListSite"][0].Resource == aws_s3_bucket.site.arn
    error_message = "list only this bucket"
  }
  assert {
    condition     = [for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement : s if s.Sid == "WriteSite"][0].Resource == "${aws_s3_bucket.site.arn}/*"
    error_message = "write only objects of this bucket"
  }
```

- [ ] **Step 3: Run the tests**

Run: `tf() { docker run --rm -v "$PWD/infra:/infra" -w /infra hashicorp/terraform:1.17 "$@"; }; tf fmt -check -recursive && tf init -backend=false && tf validate && tf test`
Expected: `Success! The configuration is valid.` and `4 passed, 0 failed.`

- [ ] **Step 4: Mutation check (do not commit)**

Temporarily break each guarded resource in turn and confirm the matching assert fails, then restore with `git checkout -- infra/*.tf`:
- `infra/site.tf`: change the `custom_error_response` `for_each` list to `[403, 500]` (same length, wrong code) → `tf test` reports `SPA fallback for exactly 403 and 404`.
- `infra/site.tf`: bucket-policy `Resource` to `aws_s3_bucket.site.arn` (drop `/*`) → `bucket policy grants objects of this bucket only`.
- `infra/github_oidc.tf`: `ListSite` `Resource` to `"${aws_s3_bucket.site.arn}/*"` → `list only this bucket`; `WriteSite` `Resource` to `aws_s3_bucket.site.arn` → `write only objects of this bucket`.
- `infra/github_oidc.tf`: duplicate the trust statement → `trust has exactly one statement`.

Expected: each mutation fails with the named message; after `git checkout -- infra/*.tf`, `tf test` is back to `4 passed, 0 failed.` and `git status` shows only the two test files changed.

- [ ] **Step 5: Add the OIDC warning comment in `infra/github_oidc.tf`**

Replace the comment above `assume_role_policy` with exactly:

```hcl
  # Only workflows running on main of this repo can assume the role. The trust checks the ref, not
  # the workflow file, so any workflow on main qualifies: never grant `id-token: write` to a
  # workflow triggered by pull_request_target, workflow_run or issue_comment (or any workflow that
  # runs PR code), since those run on main's ref.
```

Run `tf fmt -check -recursive` → no output.

- [ ] **Step 6: Extend `.gitignore`**

Under the `# Terraform` block add `crash.log`, `crash.*.log`, `override.tf`, `override.tf.json`, `*_override.tf`, `*_override.tf.json` (one per line).

Run: `git ls-files -ci --exclude-standard`
Expected: no output (no tracked file is now ignored).

- [ ] **Step 7: Commit**

```bash
git add infra/tests/site.tftest.hcl infra/tests/github_oidc.tftest.hcl infra/github_oidc.tf .gitignore
git commit -m "test(infra): pin bucket/policy resources, trust size and SPA error codes; ignore Terraform crash and override files"
```

---

### Task 2: Public-board avatar E2E covers all placements and waits before the negative check

**Files:**
- Modify: `web/e2e/public-board.spec.ts` (the avatar block, currently lines ~68–74)

**Interfaces:**
- Consumes: `PublicBoardPage` renders `PersonName` (an `img` only for `https:` URLs) in 3 places for the owner: the card tile in column `To do`, `Assignee:` in the card dialog, and the comment author in region `Comments`. The open card is kept in `?card=` so it survives `reload()`.
- Produces: nothing other tasks use.

- [ ] **Step 1: Change the assertions**

Positive check: replace `await expect(anon.locator(\`img[src="${AVATAR}"]\`).first()).toBeVisible()` with
`await expect(anon.locator(\`img[src="${AVATAR}"]\`)).toHaveCount(3)`.

Negative check: after `await anon.reload()`, wait for all 3 places to show the owner's name before asserting no images:

```ts
  const reloaded = anon.getByRole('dialog', { name: `Visible ${s}` })
  await expect(anon.getByRole('region', { name: 'To do' }).getByRole('button', { name: `Visible ${s}` })).toContainText(owner)
  await expect(reloaded.getByText(`Assignee: ${owner}`)).toBeVisible()
  await expect(reloaded.getByRole('region', { name: 'Comments' })).toContainText(`hello ${s}`)
  await expect(reloaded.getByRole('region', { name: 'Comments' })).toContainText(owner)
  await expect(anon.locator('main img')).toHaveCount(0)
```

(The existing single `To do` line after reload is folded into this block; keep the rest of the test unchanged.)

- [ ] **Step 2: Prove the positive check bites (do not commit)**

Temporarily change the `assignee=` prop in `web/src/public/PublicBoardPage.tsx` (~line 116) from `<PersonName profile={…} />` to `names.data?.get(openCard.assignee_id)?.name`, run the test, expect FAIL `Expected: 3 Received: 2`; restore with `git checkout -- web/src/public/PublicBoardPage.tsx`.

Run: `cd web && npx playwright test e2e/public-board.spec.ts`
(Local Supabase must be running, and ghosts off — see README "Local development".)

- [ ] **Step 3: Run the spec and the whole E2E suite**

Run: `cd web && npx playwright test e2e/public-board.spec.ts && npm run test:e2e`
Expected: all passed (44 tests, as before), 0 failed.

- [ ] **Step 4: Commit**

```bash
git add web/e2e/public-board.spec.ts
git commit -m "test(web): assert all three public avatars and wait for comments before the negative check"
```

---

### Task 3: README — explicit redirect URLs, OIDC warning, accepted trade-offs

**Files:**
- Modify: `README.md` ("Deploy your own" steps 3 and 6, "Known trade-offs")

**Interfaces:**
- Consumes: Terraform output `site_url` (`https://<dist>.cloudfront.net`); the warning text from Task 1 Step 5.
- Produces: nothing.

- [ ] **Step 1: Step 3, Auth URL configuration**

Replace the bullet "Auth → URL configuration: Site URL and redirect URLs = your CloudFront URL (…)" with:

```markdown
   - Auth → URL configuration: **Site URL** = `https://<dist>.cloudfront.net` (the `site_url`
     output of the Terraform step); **Redirect URLs** = `https://<dist>.cloudfront.net/**`, so
     sign-in redirects back to deep links such as `/invite/<token>` are explicitly allowed.
```

- [ ] **Step 2: Step 6, OIDC warning**

After "No AWS keys: the Deploy workflow assumes the Terraform-created role via OIDC, and only from `main`." append (same paragraph):
"The trust checks the branch, not the workflow file: never give `id-token: write` to a workflow triggered by `pull_request_target`, `workflow_run` or `issue_comment` (or any workflow that runs PR code), since those run on `main`'s ref."

- [ ] **Step 3: Three entries at the end of "Known trade-offs"** (after the 403/404 fallback entry)

```markdown
- **The smoke test's `cron-guard` check can't tell a missing `CRON_SECRET` from a set one.** The
  guard rejects every request when the secret is unset, so the expected 401 also comes back then;
  a missing secret shows up as ghosts and resets not running.
- **Avatar URLs act like tracking pixels for anonymous viewers.** Public boards load each
  assignee's and commenter's `https` avatar from wherever it is hosted, so that host sees the
  viewer's IP (the referrer is not sent).
- **`DRY_RUN=1 scripts/deploy-web.sh` prints commands without shell quoting**, so its output is
  for reading, not for copy-pasting when paths contain spaces.
```

- [ ] **Step 4: Verify**

Run: `grep -n 'cloudfront.net/\*\*' README.md && grep -n 'pull_request_target' README.md infra/github_oidc.tf && (cd web && node ../scripts/gen-rls-docs.mjs --check)`
Expected: one hit for the redirect URL, one hit in each file for `pull_request_target`, and the docs check exits 0.

- [ ] **Step 5: Commit**

```bash
git add README.md
git commit -m "docs: explicit Supabase redirect URLs, OIDC workflow warning, three accepted trade-offs"
```

---

## After the plan

Update the memory note `plan-5-status` (minors done), then ask the owner before pushing `plan-5-aws-deploy-readme` and opening PR #5 against `main`.
