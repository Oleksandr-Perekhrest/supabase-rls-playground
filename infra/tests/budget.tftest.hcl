mock_provider "aws" {}

variables { budget_email = "owner@example.com" }

run "budget" {
  command = apply

  assert {
    condition     = aws_budgets_budget.monthly.limit_amount == "1" && aws_budgets_budget.monthly.time_unit == "MONTHLY" && aws_budgets_budget.monthly.budget_type == "COST"
    error_message = "$1 monthly cost budget"
  }
  assert {
    condition     = alltrue([for n in aws_budgets_budget.monthly.notification : n.subscriber_email_addresses == toset(["owner@example.com"])])
    error_message = "alerts go to the owner"
  }
}

run "rejects_bad_email" {
  command = plan

  variables { budget_email = "not-an-email" }

  expect_failures = [var.budget_email]
}
