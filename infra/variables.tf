variable "project" {
  type    = string
  default = "supabase-rls-playground"
}

variable "aws_region" {
  type    = string
  default = "eu-central-1"
}

variable "github_repo" {
  type    = string
  default = "Oleksandr-Perekhrest/supabase-rls-playground"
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
