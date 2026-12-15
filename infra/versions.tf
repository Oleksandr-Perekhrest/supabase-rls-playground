terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Partial configuration: `bucket` and `region` come from backend.hcl
  # (see backend.hcl.example): terraform init -backend-config=backend.hcl
  backend "s3" {
    key          = "site/terraform.tfstate"
    use_lockfile = true
    encrypt      = true
  }
}

provider "aws" {
  region = var.aws_region
}
