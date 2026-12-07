# BroncoFind

BroncoFind is a Cal Poly Pomona lost-and-found web application. Users can create an account, report lost or found items, add descriptions and locations, analyze optional photos, and submit claims. Staff can review possible matches, approve or reject claims, and archive reports.

## Main features

- Cognito account registration, email login, and sign-out through Amplify UI
- Lost-item reports without requiring a photo
- Found-item reports with optional photos
- Item title, category, color, building, room/area, and description fields
- Interactive campus map using Leaflet and OpenStreetMap tiles
- Optional photo analysis with Amazon Rekognition
- Automatic lost/found matching using normalized categories, keywords, color, building, room, brand, and model
- Staff review of claims and possible matches
- Claim approval or rejection
- Report status updates, match alerts, and report archiving

## Project structure

| File or folder | Purpose |
|---|---|
| `index.html` | Main application page and report forms |
| `app.js` | Frontend behavior, map, reports, claims, matching display, and API calls |
| `styles.css`, `auth.css`, `overrides.css` | Application and authentication styling |
| `auth.js`, `auth.jsx` | Amplify and Cognito authentication setup |
| `lambda/index.mjs` | Rekognition image-analysis Lambda handler |
| `lambda/reports.mjs` | Reports, claims, matching, status, and archive Lambda handler |
| `deploy.ps1` | S3 and CloudFront frontend deployment script |
| `server.mjs` | Optional local development server and fallback data server |
| `package.json` | Frontend dependencies and build command |
| `*-policy.json` | IAM policy and trust-policy examples |

## AWS services

- **Amazon S3** stores the static frontend files. The bucket is private and is not directly public.
- **Amazon CloudFront** serves the frontend over HTTPS. CloudFront uses Origin Access Control to read from the private S3 bucket.
- **Amazon Cognito** provides user registration and email-based sign-in.
- **AWS Amplify UI** supplies the authentication interface in the browser. Amplify UI is a library, not a separate AWS hosting service in this project.
- **Amazon API Gateway HTTP API** exposes the authenticated backend routes.
- **AWS Lambda** runs the backend without a continuously running server. One function analyzes photos and another manages reports and claims.
- **Amazon Rekognition** detects image labels, dominant colors, and moderation labels when a user chooses to analyze a photo.
- **Amazon DynamoDB** stores reports, claims, and generated possible matches.
- **AWS IAM** controls Lambda permissions and the CloudFront-to-S3 access policy.
- **Amazon CloudWatch Logs** receives Lambda execution logs for troubleshooting.

### Map provider clarification

The current map uses the Leaflet JavaScript library with OpenStreetMap tiles. Amazon Location Service is not currently configured or called by the application. The map displays campus coordinates and report pins in the browser.

## Architecture and request flow

```text
Browser
  |
  | HTTPS through CloudFront
  v
CloudFront ---> private S3 bucket (HTML, CSS, JavaScript)
  |
  | API requests with Cognito JWT
  v
API Gateway HTTP API
  |
  +--> reports Lambda ---> DynamoDB reports/claims/matches tables
  |
  +--> Rekognition Lambda ---> Amazon Rekognition
```

### Photo-analysis flow

1. The user selects a JPEG or PNG image.
2. The browser reads the file and converts it to Base64.
3. The browser sends the Base64 image as JSON to the API Gateway analysis route.
4. API Gateway checks the Cognito JWT authorizer.
5. The Rekognition Lambda converts the Base64 value to bytes.
6. Lambda calls `DetectLabels` with a minimum confidence of 70, image properties, and up to three dominant colors.
7. Lambda calls `DetectModerationLabels` with a minimum confidence of 70.
8. The Lambda response returns labels, a dominant color, and moderation results to the browser.

Photos are sent directly to the Rekognition Lambda for analysis. The current implementation does not upload analyzed photos to S3 or permanently store them.

## Matching behavior

The reports Lambda compares active lost and found reports. It normalizes common synonyms such as headphones/earbuds/AirPods, laptop/MacBook, bottle/flask, and backpack/bag.

The score uses these weights:

- Same normalized category: 30 points
- Same color: 15 points
- Same building: 15 points
- Same room or area: 8 points
- Shared title/description/color keywords: up to 20 points
- Same brand: 7 points
- Same model: 10 points

Scores are capped at 99. Scores of 80 or higher are high-confidence matches. Scores from 50 through 79 are possible matches for staff review. Scores below 50 are not returned as likely matches. Staff approval is still required before an item is reserved for pickup.

The current matcher does not compare map-pin distance, report time, or image similarity. Rekognition results assist with photo analysis but are not currently included in the automatic matching score.

## Prerequisites

- Windows PowerShell or another PowerShell-compatible shell
- Node.js and npm
- AWS CLI version 2
- An AWS account with permission to deploy the frontend and update the Lambda functions
- An existing Cognito user pool, API Gateway HTTP API, Lambda functions, DynamoDB tables, and CloudFront distribution for the deployed configuration

Do not place AWS access keys, passwords, or other secrets in this repository.

## Install dependencies

From the project directory:

```powershell
npm install
```

The main dependencies are `aws-amplify`, `@aws-amplify/ui-react`, React, ReactDOM, and Vite.

## Configuration

The deployed frontend configuration is currently in `auth.jsx` and `app.js`:

- Cognito user pool ID and app client ID are configured in `auth.jsx`.
- The API Gateway base URL is configured in `app.js`.
- The AWS region is `us-east-2`.

When creating a new environment, replace those identifiers with the new environment's values. The API Gateway HTTP API must allow the frontend origin and use a Cognito JWT authorizer. Lambda environment variable names are:

- `REPORTS_TABLE`
- `CLAIMS_TABLE`
- `MATCHES_TABLE`

The values should be the names of the DynamoDB tables in the selected AWS account and region.

## Local development

The application can be previewed as static files with a local web server. The optional `server.mjs` file provides a local API and fallback data for development, but it is not the production AWS backend.

The production frontend calls API Gateway directly. A valid Cognito session is required for protected API operations.

## Deployment

### Frontend

1. Sign in to AWS CLI using an account with the required permissions.
2. Confirm that the selected AWS region is `us-east-2`.
3. Run:

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```

The script creates or reuses the S3 bucket, enables S3 public-access blocking, enables bucket-owner enforcement, syncs the frontend files, configures CloudFront Origin Access Control, updates the S3 bucket policy, and creates a CloudFront invalidation.

The script does not deploy the Lambda source files or create the DynamoDB, Cognito, or API Gateway resources. Those resources must already exist or be provisioned separately with the required IAM permissions.

### Lambda functions

The Lambda source files are in the `lambda` folder. Deploy them using the AWS Lambda console or AWS CLI after packaging the handler and its dependencies as required by the selected runtime. The reports handler is `reports.handler`; the Rekognition handler is `index.handler`.

### IAM permissions

The Lambda roles need permissions for their specific work:

- Rekognition Lambda: Rekognition label/moderation operations and CloudWatch Logs
- Reports Lambda: DynamoDB read/write operations on the reports, claims, and matches tables and CloudWatch Logs
- CloudFront: read-only access to objects in the private S3 bucket through the distribution's Origin Access Control

Use least-privilege policies and do not grant application users AWS administrator permissions.

## Using the application

1. Open the deployed CloudFront URL.
2. Create an account or sign in through the Amplify UI form.
3. Choose **Report an item**.
4. Select **I found an item** or **I lost an item**.
5. Enter the item details and location. A photo is optional for lost-item reports.
6. Optionally analyze a selected photo with Rekognition.
7. Save the report.
8. Review submitted items under **Your report status**.
9. Staff can open the staff workspace to review claims and possible matches.
10. Staff can approve or reject a claim. An approved match updates the item status and tells the person who reported the lost item to visit the Game Room front desk with a private identifying detail.

## Known limitations

- Amazon Location Service is not currently used; the map uses Leaflet and OpenStreetMap.
- Photo analysis uses Base64 requests and does not store the original photo in S3.
- Automatic matching is a weighted heuristic, not a machine-learning probability.
- Map-pin distance, report time, and Rekognition image similarity are not included in the match score.
- Staff authorization is not represented by a separate Cognito group in the current frontend; staff controls are application features and should receive stronger role-based authorization before production use.
- The deployment script handles frontend hosting but does not fully provision the entire backend infrastructure as infrastructure-as-code.

## Security reminder

Never commit AWS access keys, secret keys, passwords, private tokens, or other credentials. Use temporary AWS CLI authentication or an approved IAM role, and keep production secrets outside the repository.
