# Infrastructure runbook

One Terraform root module: private S3 bucket + CloudFront (site), a $1 monthly
budget alert, and a GitHub OIDC role that deploys only this site. Free tier only.

## Prerequisites

- `brew install terraform awscli`
- An IAM Identity Center or admin user for the one-time local apply
  (`aws configure sso`, then `export AWS_PROFILE=<profile>`).

## 1. Bootstrap the state bucket (once, never managed by Terraform)

```sh
REGION=eu-central-1
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
BUCKET=supabase-rls-playground-tfstate-$ACCOUNT

aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" \
  --create-bucket-configuration LocationConstraint="$REGION"
aws s3api put-bucket-versioning --bucket "$BUCKET" \
  --versioning-configuration Status=Enabled
aws s3api put-public-access-block --bucket "$BUCKET" \
  --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-encryption --bucket "$BUCKET" \
  --server-side-encryption-configuration \
  '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
```

## 2. Apply

```sh
cd infra
cp backend.hcl.example backend.hcl   # put your account id into the bucket name
terraform init -backend-config=backend.hcl
terraform apply -var budget_email=you@example.com -var github_repo=<owner>/<repo>
```

`github_repo` defaults to this repository; set it to yours or the deploy role will not trust your
workflow. If the account already has a GitHub OIDC provider
(`token.actions.githubusercontent.com`), apply fails with `EntityAlreadyExists`: run
`terraform import aws_iam_openid_connect_provider.github <provider-arn>` and apply again.

## 3. Wire the outputs into GitHub

Settings -> Secrets and variables -> Actions -> **Variables**:

| Terraform output  | GitHub variable              |
| ----------------- | ---------------------------- |
| `site_bucket`     | `S3_BUCKET`                  |
| `distribution_id` | `CLOUDFRONT_DISTRIBUTION_ID` |
| `site_url`        | `SITE_URL`                   |
| `deploy_role_arn` | `AWS_ROLE_ARN`               |
| (the region)      | `AWS_REGION` (`eu-central-1`) |

## 4. Confirm the budget email

If AWS sends a confirmation email for the budget alert, confirm it.
