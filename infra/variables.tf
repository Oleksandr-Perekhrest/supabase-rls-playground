variable "project" {
  type    = string
  default = "supabase-rls-playground"
}

variable "aws_region" {
  type    = string
  default = "eu-north-1"
}

variable "github_repo" {
  type    = string
  default = "Oleksandr-Perekhrest/supabase-rls-playground"

  validation {
    condition     = can(regex("^[^/\\s]+/[^/\\s]+$", var.github_repo))
    error_message = "github_repo must be <owner>/<repo>."
  }
}

# GitHub issues OIDC tokens with immutable subject claims
# (repo:<owner>@<owner_id>/<repo>@<repo_id>:...), so the trust pins these numeric ids too: a renamed
# or re-created repo with the same name gets new ids and no access. Read yours with
# `gh api repos/<owner>/<repo> --jq '.owner.id, .id'`.
variable "github_owner_id" {
  type    = string
  default = "341330495"

  validation {
    condition     = can(regex("^[0-9]+$", var.github_owner_id))
    error_message = "github_owner_id must be the numeric GitHub owner id."
  }
}

variable "github_repo_id" {
  type    = string
  default = "1495914929"

  validation {
    condition     = can(regex("^[0-9]+$", var.github_repo_id))
    error_message = "github_repo_id must be the numeric GitHub repository id."
  }
}

variable "budget_email" {
  type = string

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.budget_email))
    error_message = "budget_email must be a valid email address."
  }
}

variable "budget_limit_usd" {
  type    = string
  default = "1"
}
