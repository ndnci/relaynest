# AWS IAM setup

Relaynest never needs root credentials or administrative permissions. Create IAM users (or roles
for `assume_role`) with the policies below. Replace `REGION`, `ACCOUNT_ID`, `example.com` and
resource names. Use a separate **provisioning** principal only when you want Relaynest to create
infrastructure or SMTP users; remove its permissions afterwards if you prefer.

## 1. Normal operation (sending, domains, statistics, receiving)

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "SesSendAndManageIdentities",
      "Effect": "Allow",
      "Action": [
        "ses:SendEmail",
        "ses:SendRawEmail",
        "ses:CreateEmailIdentity",
        "ses:GetEmailIdentity",
        "ses:DeleteEmailIdentity",
        "ses:PutEmailIdentityMailFromAttributes",
        "ses:GetAccount",
        "ses:GetSendStatistics"
      ],
      "Resource": "*"
    },
    {
      "Sid": "ReadInboundBuffer",
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::RELAYNEST-INGRESS-BUCKET/relaynest-inbound/*"
    },
    {
      "Sid": "ConsumeNotifications",
      "Effect": "Allow",
      "Action": ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"],
      "Resource": "arn:aws:sqs:REGION:ACCOUNT_ID:relaynest-*-ses-inbound"
    },
    {
      "Sid": "Identity",
      "Effect": "Allow",
      "Action": ["sts:GetCallerIdentity"],
      "Resource": "*"
    }
  ]
}
```

`s3:DeleteObject` is only used when *Delete from the ingress bucket once stored* is enabled; the
bucket also has a 30-day lifecycle expiry as a safety net.

## 2. Infrastructure provisioning (optional, dry-run first)

Needed only for <UiPath :items="['Providers','AWS resources','Create resources']" />.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "IngressBucket",
      "Effect": "Allow",
      "Action": [
        "s3:CreateBucket", "s3:ListBucket", "s3:PutBucketPolicy", "s3:PutBucketPublicAccessBlock",
        "s3:PutEncryptionConfiguration", "s3:PutLifecycleConfiguration"
      ],
      "Resource": "arn:aws:s3:::relaynest-*"
    },
    {
      "Sid": "Notifications",
      "Effect": "Allow",
      "Action": ["sns:CreateTopic", "sns:SetTopicAttributes", "sns:Subscribe", "sns:GetTopicAttributes"],
      "Resource": "arn:aws:sns:REGION:ACCOUNT_ID:relaynest-*"
    },
    {
      "Sid": "Queue",
      "Effect": "Allow",
      "Action": ["sqs:CreateQueue", "sqs:GetQueueUrl", "sqs:GetQueueAttributes", "sqs:SetQueueAttributes"],
      "Resource": "arn:aws:sqs:REGION:ACCOUNT_ID:relaynest-*"
    },
    {
      "Sid": "ReceiptRules",
      "Effect": "Allow",
      "Action": [
        "ses:DescribeActiveReceiptRuleSet", "ses:CreateReceiptRuleSet", "ses:SetActiveReceiptRuleSet",
        "ses:CreateReceiptRule", "ses:UpdateReceiptRule", "ses:DescribeReceiptRule",
        "ses:CreateConfigurationSet", "ses:GetConfigurationSet", "ses:CreateConfigurationSetEventDestination"
      ],
      "Resource": "*"
    }
  ]
}
```

What gets created (shown in the plan before anything happens): an encrypted private S3 bucket with
a policy allowing `ses.amazonaws.com` to put objects for this account's receipt rule, an SNS topic
writable by SES, an SQS queue (14-day retention, SSE) subscribed to the topic, a receipt rule
(added to the active rule set, or a new active set if none exists) and a configuration set
publishing send/delivery/bounce/complaint/reject/delay events to the topic. S3, SNS and SQS usage
is billed by AWS.

## 3. SMTP credential provisioning (optional, dedicated connection recommended)

Configure <UiPath :items="['SMTP credential provisioning','Use dedicated IAM credentials']" /> on the SES connection and
give that principal only:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ManageRelaynestSmtpUsers",
      "Effect": "Allow",
      "Action": [
        "iam:CreateUser", "iam:DeleteUser", "iam:TagUser",
        "iam:PutUserPolicy", "iam:GetUserPolicy", "iam:DeleteUserPolicy",
        "iam:CreateAccessKey", "iam:ListAccessKeys", "iam:DeleteAccessKey"
      ],
      "Resource": "arn:aws:iam::ACCOUNT_ID:user/relaynest/*"
    },
    { "Sid": "Identity", "Effect": "Allow", "Action": "sts:GetCallerIdentity", "Resource": "*" }
  ]
}
```

The `Resource` path restricts it to users under `/relaynest/` (the default IAM path). Each SMTP
user receives exactly this inline policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "RelaynestScopedSmtpSend",
    "Effect": "Allow",
    "Action": ["ses:SendRawEmail"],
    "Resource": [
      "arn:aws:ses:REGION:ACCOUNT_ID:identity/example.com",
      "arn:aws:ses:REGION:ACCOUNT_ID:identity/jobs@example.com",
      "arn:aws:ses:REGION:ACCOUNT_ID:configuration-set/*"
    ],
    "Condition": { "StringEquals": { "ses:FromAddress": ["jobs@example.com"] } }
  }]
}
```

## 4. Route 53 DNS (optional)

Read-only: `route53:ListHostedZones`, `route53:ListResourceRecordSets`. Writes (after confirmation
in Relaynest): add `route53:ChangeResourceRecordSets` on `arn:aws:route53:::hostedzone/ZONE_ID`.

## Assume role

Choose *Assume IAM role (STS)*: Relaynest calls `sts:AssumeRole` with the access keys of a principal
allowed to assume the role (optionally with an external id) and refreshes temporary credentials
automatically. Note that SES SMTP passwords can never be derived from temporary credentials, which
is why SMTP users get their own long-lived keys.
