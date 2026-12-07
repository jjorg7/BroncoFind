# BroncoFind Group Report

**Course:** CIS 2670  
**Project:** BroncoFind — Cal Poly Pomona Lost and Found  
**Team members:** Add team member names before submitting  
**AWS Region:** `us-east-2`  
**Live application:** https://d1fnghjxu70dxk.cloudfront.net/

## 1. System overview and description

### Problem

Students frequently lose personal belongings on campus, while found items may be difficult to return to their owners. Traditional lost-and-found processes often depend on manually searching through reports or visiting several offices. BroncoFind provides a central campus application for reporting, discovering, matching, and safely claiming lost and found items.

### Intended users

- **Students and campus users:** Submit lost-item or found-item reports and review the status of their own reports.
- **Staff members:** Review possible matches, approve or reject claims, update report statuses, and archive inactive reports.
- **Campus offices:** Serve as designated pickup locations after staff verification.

### Main functions

1. Users create an account and sign in through Amazon Cognito and Amplify UI.
2. Users submit lost or found reports with an item name, category, color, location, room or area, and description.
3. Lost-item reports do not require a photo. Found-item reports may include an optional photo.
4. Users can choose a location on an interactive campus map.
5. Users may analyze a photo with Amazon Rekognition to identify labels, dominant colors, and moderation labels.
6. The backend stores reports, claims, and possible matches in DynamoDB.
7. The matching process compares normalized categories, keywords, color, building, room, brand, and model.
8. Staff review possible matches and claims before an item is reserved for pickup.
9. Approved matches update the report status and notify the lost-item reporter to visit the Game Room front desk with a private identifying detail.
10. Staff can archive reports so they no longer appear in active report queues.

### Implemented features

- Cognito registration and email login
- Amplify UI authentication interface
- Lost and found report forms
- Optional photo upload selection and Rekognition analysis
- Leaflet/OpenStreetMap campus map with report pins
- API Gateway and Lambda backend
- DynamoDB persistence for reports, claims, and matches
- Automatic possible-match scoring
- Staff claim approval and rejection
- Match alerts and report statuses
- Archive controls and report timestamps
- CloudFront-hosted public application

### Remaining limitations

- The map currently uses Leaflet with OpenStreetMap tiles. Amazon Location Service is not configured in the submitted implementation.
- Rekognition analyzes Base64 image data sent through the API; the original image is not stored in S3.
- Matching is a weighted heuristic and does not represent a verified probability.
- The matching algorithm does not currently compare map-pin distance, report time, or image similarity.
- Staff controls are implemented in the application workflow, but a production version should add a dedicated Cognito staff group and backend authorization checks for staff-only operations.
- The deployment script deploys the static frontend but does not provision every backend resource through infrastructure-as-code.

## 2. System design and AWS architecture

```text
                         HTTPS
 User browser ───────────────────────────────┐
     │                                       │
     │ Static files                          │ API requests with Cognito JWT
     v                                       v
CloudFront ───────► Private S3 bucket     API Gateway HTTP API
     │                                       │
     │ Origin Access Control                 ├────────► Reports Lambda
     │                                       │             │
     │                                       │             └──► DynamoDB
     │                                       │                  ├─ Reports
     │                                       │                  ├─ Claims
     │                                       │                  └─ Matches
     │                                       │
     │                                       └────────► Rekognition Lambda
     │                                                     │
     │                                                     └──► Amazon Rekognition
     │
     └── CloudWatch Logs receive Lambda execution logs

 User authentication: Amazon Cognito User Pool + Amplify UI
 Access control: Cognito JWT authorizer, IAM roles, and S3/CloudFront policies
 Map: Leaflet + OpenStreetMap tiles in the browser
```

### Data flow

The browser downloads the frontend through CloudFront. CloudFront reads the private S3 bucket using Origin Access Control, so the S3 bucket does not need to be publicly writable. When a user signs in, Amplify obtains Cognito tokens. The frontend sends the JWT in the `Authorization` header when calling API Gateway.

API Gateway forwards authenticated requests to Lambda. The reports Lambda reads and writes DynamoDB items and calculates possible matches. The photo-analysis Lambda sends image bytes to Rekognition and returns labels, colors, and moderation results to the browser.

## 3. AWS services and justification

### Amazon S3

S3 stores the static HTML, CSS, and JavaScript frontend files. The bucket is configured with public-access blocking and is accessed by CloudFront through Origin Access Control. S3 was selected because it provides durable, low-maintenance static object storage.

### Amazon CloudFront

CloudFront provides the public HTTPS URL and caches the frontend closer to users. It reads from the private S3 origin through Origin Access Control. This improves delivery and avoids exposing the S3 bucket directly.

### Amazon Cognito

Cognito provides account registration, email-based sign-in, and authentication tokens. The application uses a Cognito User Pool and app client. The browser uses the Amplify authentication library to manage the sign-in session.

### AWS Amplify UI

Amplify UI supplies the prebuilt authentication interface used by the frontend. Amplify UI is a frontend library in this project; it is not the service hosting the application.

### Amazon API Gateway HTTP API

API Gateway provides the HTTPS backend entry point. It routes authenticated requests for reports, claims, matches, statuses, and image analysis to Lambda functions. A Cognito JWT authorizer validates signed-in users.

### AWS Lambda

Lambda runs backend code only when requests arrive, eliminating the need to operate an always-running server. The project has one Lambda for Rekognition analysis and one Lambda for reports, claims, matching, and status changes. The deployed runtime is Node.js 22.x.

### Amazon Rekognition

Rekognition analyzes optional uploaded photos. The Lambda calls `DetectLabels` with a minimum confidence of 70 and image properties enabled, including up to three dominant colors. It also calls `DetectModerationLabels` with a minimum confidence of 70.

### Amazon DynamoDB

DynamoDB stores reports, claims, and possible matches. It was selected because the application needs simple key-based reads and writes with automatic scaling and no server management.

### AWS IAM

IAM controls access between AWS services. Lambda execution roles allow the functions to write logs, call Rekognition, and access only the DynamoDB operations required by the application. CloudFront receives read access to the private S3 origin through the bucket policy and Origin Access Control.

### Amazon CloudWatch Logs

Lambda execution logs are written to CloudWatch Logs. These logs support troubleshooting of failed API requests, DynamoDB operations, and Rekognition calls.

### Map libraries and services

The current map is implemented with Leaflet and OpenStreetMap tiles. It is not Amazon Location Service. Leaflet displays the map and markers in the browser, while the application stores campus location coordinates with reports.

## 4. Setup, deployment, and configuration

### Prerequisites

- Node.js and npm
- AWS CLI version 2
- PowerShell on Windows
- An AWS account with permission to use S3, CloudFront, Cognito, API Gateway, Lambda, Rekognition, DynamoDB, IAM, and CloudWatch
- Access to the project AWS account and selected region

AWS credentials must be supplied through an approved temporary login or IAM role. Credentials must not be committed to GitHub or included in the report.

### Install dependencies

From the `BroncoFind` directory:

```powershell
npm install
```

The frontend uses `aws-amplify`, `@aws-amplify/ui-react`, React, ReactDOM, and Vite.

### Required AWS resources

The deployed application requires:

- An S3 bucket for the frontend
- A CloudFront distribution with an S3 Origin Access Control
- A Cognito User Pool and app client
- An API Gateway HTTP API with a Cognito JWT authorizer
- A Rekognition Lambda function
- A reports Lambda function
- DynamoDB tables for reports, claims, and matches
- IAM execution roles and policies for the Lambda functions
- CloudWatch log groups created by Lambda

The selected region for regional resources is `us-east-2`.

### Frontend configuration

The Cognito configuration is in `auth.jsx`. The API Gateway base URL is in `app.js`. When deploying to a different account or environment, replace the existing Cognito and API Gateway identifiers with values from that environment. Do not replace them with access keys or secret credentials.

The reports Lambda expects these environment variable names:

```text
REPORTS_TABLE
CLAIMS_TABLE
MATCHES_TABLE
```

Their values should be the names of the corresponding DynamoDB tables.

### Deploy the frontend

The `deploy.ps1` script performs the static hosting deployment:

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```

The script:

1. Determines the AWS account and selected region.
2. Creates or reuses the S3 bucket.
3. Enables S3 public-access blocking and bucket-owner enforcement.
4. Uploads the frontend files to S3.
5. Creates or reuses a CloudFront Origin Access Control.
6. Applies a bucket policy allowing only the CloudFront distribution to read objects.
7. Creates a CloudFront invalidation and waits for deployment.

The script does not create the Cognito, API Gateway, Lambda, DynamoDB, or IAM resources. Those resources must be configured separately before the production API can work.

### Deploy Lambda functions

The Lambda source is located in the `lambda` directory. The functions must be packaged and uploaded through the AWS Lambda console or AWS CLI. The handler names are:

- Rekognition function: `index.handler`
- Reports function: `reports.handler`

The reports Lambda requires access to the three DynamoDB tables and CloudWatch Logs. The Rekognition Lambda requires Rekognition API permissions and CloudWatch Logs permissions.

## 5. Application usage

1. Open the CloudFront application URL.
2. Create an account or sign in using the Amplify UI form.
3. Select **Report an item**.
4. Choose either a lost-item or found-item report.
5. Enter the item name, category, color, building, room or area, and description.
6. Select a location on the campus map if needed.
7. Optionally choose a photo and select **Analyze photo with Rekognition**.
8. Select **Save report**.
9. View the submitted report under **Your report status**.
10. Staff can open the staff workspace to review claims and possible matches.
11. Staff can approve or reject a claim or match.
12. An approved match changes the found item to reserved status and displays pickup instructions for the Game Room front desk.

## 6. Matching and approval workflow

The reports Lambda compares active found reports with active lost reports. The score uses the following weights:

| Factor | Maximum points |
|---|---:|
| Normalized category | 30 |
| Color | 15 |
| Building | 15 |
| Room or area | 8 |
| Shared title/description/color keywords | 20 |
| Brand | 7 |
| Model | 10 |

The result is capped at 99. Scores of 80 or higher are high-confidence matches. Scores from 50 through 79 are placed in the staff review results. Scores below 50 are not returned as likely matches. The score only identifies a possible relationship; staff approval is required before pickup.

When staff approves a match, the reports Lambda updates the found item to `RESERVED` and writes a match alert to the lost report. The alert tells the reporter to visit the Game Room front desk with a private identifying detail. This verification step helps reduce false claims.

## 7. Testing and validation

The core workflow can be tested by:

1. Creating two accounts or using separate browser sessions.
2. Submitting a found report for an item.
3. Submitting a similar lost report with matching category and identifying details.
4. Checking that a possible match appears in the staff workspace.
5. Submitting a claim from the found item.
6. Approving or rejecting the claim as staff.
7. Confirming that the report status and pickup alert update.
8. Testing a lost report without selecting a photo.
9. Selecting a photo and confirming that Rekognition returns labels or colors.
10. Archiving a report and confirming it no longer appears in active queues.

## 8. Optional AI usage disclosure

The team may disclose the use of AI-assisted development tools in the final report according to the course project’s AI policy. If included, the disclosure should identify the tools used, the portions of the project they assisted with, and how the team reviewed, tested, modified, and validated the generated suggestions. The team remains responsible for verifying the code, AWS configuration, security settings, and report accuracy.

## 9. Submission notes

Each group member must submit the same final artifacts individually through their own Canvas account:

- The final source code as a ZIP file or accessible GitHub repository link
- This group report as the required report document

Before submitting, add the team member names, confirm that the repository is accessible to the instructor, and make sure no credentials or secret values are included.
