mock_provider "aws" {}

variables { budget_email = "owner@example.com" }

run "deploy_role" {
  command = apply

  assert {
    condition     = aws_iam_openid_connect_provider.github.url == "https://token.actions.githubusercontent.com"
    error_message = "GitHub OIDC url"
  }
  assert {
    condition     = jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:sub"] == "repo:Oleksandr-Perekhrest@341330495/supabase-rls-playground@1495914929:ref:refs/heads/main"
    error_message = "trust pinned to main of this repo by immutable owner and repo ids"
  }
  assert {
    condition     = jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition.StringEquals["token.actions.githubusercontent.com:aud"] == "sts.amazonaws.com"
    error_message = "audience"
  }
  assert {
    condition     = length(jsondecode(aws_iam_role_policy.deploy.policy).Statement) == 3
    error_message = "three statements"
  }
  assert {
    condition     = alltrue([for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement : !contains(flatten([s.Resource]), "*")])
    error_message = "no wildcard resources"
  }
  assert {
    condition     = [for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement : s if s.Sid == "InvalidateSite"][0].Resource == aws_cloudfront_distribution.site.arn
    error_message = "invalidate only this distribution"
  }
  assert {
    condition     = sort(flatten([[for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement : s if s.Sid == "WriteSite"][0].Action])) == tolist(["s3:DeleteObject", "s3:GetObject", "s3:PutObject"])
    error_message = "object actions"
  }
  assert {
    condition     = length(jsondecode(aws_iam_role.deploy.assume_role_policy).Statement) == 1
    error_message = "trust has exactly one statement"
  }
  assert {
    condition     = jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Effect == "Allow" && jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Action == "sts:AssumeRoleWithWebIdentity"
    error_message = "trust allows only AssumeRoleWithWebIdentity"
  }
  assert {
    condition     = jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Principal == { Federated = aws_iam_openid_connect_provider.github.arn }
    error_message = "trust principal is only the GitHub OIDC provider"
  }
  assert {
    condition     = keys(jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition) == ["StringEquals"] && length(jsondecode(aws_iam_role.deploy.assume_role_policy).Statement[0].Condition.StringEquals) == 2
    error_message = "trust conditions are exactly the StringEquals aud and sub pins"
  }
  assert {
    condition     = [for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement : s if s.Sid == "ListSite"][0].Resource == aws_s3_bucket.site.arn
    error_message = "list only this bucket"
  }
  assert {
    condition     = [for s in jsondecode(aws_iam_role_policy.deploy.policy).Statement : s if s.Sid == "WriteSite"][0].Resource == "${aws_s3_bucket.site.arn}/*"
    error_message = "write only objects of this bucket"
  }
}
