mock_provider "aws" {}

variables { budget_email = "owner@example.com" }

run "site" {
  command = apply

  assert {
    condition     = alltrue([aws_s3_bucket_public_access_block.site.block_public_acls, aws_s3_bucket_public_access_block.site.block_public_policy, aws_s3_bucket_public_access_block.site.ignore_public_acls, aws_s3_bucket_public_access_block.site.restrict_public_buckets])
    error_message = "bucket must block all public access"
  }
  assert {
    condition     = aws_cloudfront_distribution.site.default_root_object == "index.html"
    error_message = "root object"
  }
  assert {
    condition     = length(aws_cloudfront_distribution.site.custom_error_response) == 2 && toset([for r in aws_cloudfront_distribution.site.custom_error_response : r.error_code]) == toset([403, 404]) && alltrue([for r in aws_cloudfront_distribution.site.custom_error_response : r.response_code == 200 && r.response_page_path == "/index.html"])
    error_message = "SPA fallback for exactly 403 and 404"
  }
  assert {
    condition     = length(jsondecode(aws_s3_bucket_policy.site.policy).Statement) == 1 && jsondecode(aws_s3_bucket_policy.site.policy).Statement[0].Resource == "${aws_s3_bucket.site.arn}/*"
    error_message = "bucket policy grants objects of this bucket only"
  }
  assert {
    condition     = one(aws_cloudfront_distribution.site.default_cache_behavior).viewer_protocol_policy == "redirect-to-https"
    error_message = "https only"
  }
  assert {
    condition     = aws_cloudfront_distribution.site.price_class == "PriceClass_100"
    error_message = "cheapest price class"
  }
  assert {
    condition     = one(aws_cloudfront_distribution.site.origin).origin_access_control_id == aws_cloudfront_origin_access_control.site.id
    error_message = "origin uses OAC"
  }
  assert {
    condition     = jsondecode(aws_s3_bucket_policy.site.policy).Statement[0].Principal.Service == "cloudfront.amazonaws.com"
    error_message = "only CloudFront reads"
  }
  assert {
    condition     = jsondecode(aws_s3_bucket_policy.site.policy).Statement[0].Condition.StringEquals["AWS:SourceArn"] == aws_cloudfront_distribution.site.arn
    error_message = "only this distribution"
  }
  assert {
    condition     = startswith(output.site_url, "https://")
    error_message = "site_url is https"
  }
}
