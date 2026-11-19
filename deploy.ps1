$ErrorActionPreference = 'Stop'
$Aws = 'C:\Users\jjorg\AppData\Local\Programs\Amazon\AWSCLIV2\aws.exe'
$Profile = 'default'
$Region = 'us-east-2'
$Account = (& $Aws sts get-caller-identity --profile $Profile --query Account --output text).Trim()
$Bucket = "broncofind-$Account-$Region"
$Temp = Join-Path $env:TEMP "broncofind-deploy"
New-Item -ItemType Directory -Force -Path $Temp | Out-Null

function Write-Utf8NoBom($Path, $Value) { [System.IO.File]::WriteAllText($Path, $Value, [System.Text.UTF8Encoding]::new($false)) }
function AwsJson { param([Parameter(ValueFromRemainingArguments=$true)][string[]]$CliArgs); $raw = & $Aws @CliArgs --profile $Profile --output json; if ($LASTEXITCODE -ne 0) { throw "AWS command failed: $($CliArgs -join ' ')" }; $raw | ConvertFrom-Json }

$exists = $true
try { & $Aws s3api head-bucket --bucket $Bucket --profile $Profile 2>$null } catch { $exists = $false }
if (-not $exists) {
  & $Aws s3api create-bucket --bucket $Bucket --region $Region --create-bucket-configuration LocationConstraint=$Region --profile $Profile | Out-Null
}
& $Aws s3api put-public-access-block --bucket $Bucket --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true --profile $Profile | Out-Null
$ownershipPath = Join-Path $Temp 'ownership.json'; Write-Utf8NoBom $ownershipPath '{"Rules":[{"ObjectOwnership":"BucketOwnerEnforced"}]}'
& $Aws s3api put-bucket-ownership-controls --bucket $Bucket --ownership-controls "file://$ownershipPath" --profile $Profile | Out-Null
& $Aws s3 sync . "s3://$Bucket" --exclude '.git/*' --exclude 'node_modules/*' --exclude 'lambda/*' --exclude 'deploy.ps1' --exclude '*.json' --exclude 'auth.jsx' --exclude 'vite.config.js' --exclude 'package-lock.json' --exclude 'package.json' --exclude 'server.mjs' --profile $Profile --delete | Out-Null

$oacName = 'broncofind-oac'
$oac = AwsJson 'cloudfront' 'list-origin-access-controls'
$oacId = ($oac.OriginAccessControlList.Items | Where-Object { $_.Name -eq $oacName } | Select-Object -First 1 -ExpandProperty Id)
if (-not $oacId) {
  $oacConfig = @{ Name=$oacName; Description='OAC for private BroncoFind S3 origin'; SigningProtocol='sigv4'; SigningBehavior='always'; OriginAccessControlOriginType='s3' } | ConvertTo-Json -Compress
  $oacPath = Join-Path $Temp 'oac.json'; Write-Utf8NoBom $oacPath $oacConfig
  $oacId = (AwsJson 'cloudfront' 'create-origin-access-control' '--origin-access-control-config' "file://$oacPath").OriginAccessControl.Id
}

$distList = AwsJson 'cloudfront' 'list-distributions'
$dist = $distList.DistributionList.Items | Where-Object { $_.Origins.Items.DomainName -contains "$Bucket.s3.$Region.amazonaws.com" } | Select-Object -First 1
if (-not $dist) {
  $callerRef = "broncofind-$(Get-Date -Format yyyyMMddHHmmss)"
  $config = @{ Comment='BroncoFind lost and found app'; Enabled=$true; CallerReference=$callerRef; DefaultRootObject='index.html'; PriceClass='PriceClass_100'; HttpVersion='http2and3'; Origins=@{ Quantity=1; Items=@(@{ Id='s3-broncofind'; DomainName="$Bucket.s3.$Region.amazonaws.com"; OriginAccessControlId=$oacId; S3OriginConfig=@{ OriginAccessIdentity='' } }) }; DefaultCacheBehavior=@{ TargetOriginId='s3-broncofind'; ViewerProtocolPolicy='redirect-to-https'; Compress=$true; AllowedMethods=@{ Quantity=2; Items=@('GET','HEAD'); CachedMethods=@{ Quantity=2; Items=@('GET','HEAD') } }; ForwardedValues=@{ QueryString=$false; Cookies=@{ Forward='none' } }; MinTTL=0; DefaultTTL=86400; MaxTTL=31536000 }; CustomErrorResponses=@{ Quantity=1; Items=@(@{ ErrorCode=404; ResponsePagePath='/index.html'; ResponseCode='200'; ErrorCachingMinTTL=0 }) }; ViewerCertificate=@{ CloudFrontDefaultCertificate=$true; MinimumProtocolVersion='TLSv1.2_2021' } } | ConvertTo-Json -Depth 12
  $configPath = Join-Path $Temp 'distribution.json'; Write-Utf8NoBom $configPath $config
  $dist = (AwsJson 'cloudfront' 'create-distribution' '--distribution-config' "file://$configPath").Distribution
}

$sourceArn = "arn:aws:cloudfront::{0}:distribution/{1}" -f $Account, $dist.Id
$policy = @{ Version='2012-10-17'; Statement=@(@{ Sid='AllowCloudFrontServicePrincipalReadOnly'; Effect='Allow'; Principal=@{ Service='cloudfront.amazonaws.com' }; Action='s3:GetObject'; Resource="arn:aws:s3:::$Bucket/*"; Condition=@{ StringEquals=@{ 'AWS:SourceArn'=$sourceArn } } }) } | ConvertTo-Json -Depth 8
$policyPath = Join-Path $Temp 'bucket-policy.json'; Write-Utf8NoBom $policyPath $policy
& $Aws s3api put-bucket-policy --bucket $Bucket --policy "file://$policyPath" --profile $Profile | Out-Null
& $Aws cloudfront create-invalidation --distribution-id $dist.Id --paths '/*' --profile $Profile | Out-Null

Write-Output "BUCKET=$Bucket"
Write-Output "DISTRIBUTION_ID=$($dist.Id)"
Write-Output "CLOUDFRONT_URL=https://$($dist.DomainName)"
Write-Output 'Waiting for CloudFront deployment...'
& $Aws cloudfront wait distribution-deployed --id $dist.Id --profile $Profile
Write-Output 'DEPLOYED=true'
