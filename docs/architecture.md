# Static System Architecture

## Goals

The system helps growers, students, and educators record garden activity, understand progress, and connect classroom work to shared garden resources. It prioritizes simple mobile use, privacy, consistent permissions, and maintainability as adoption grows.

## Component model

| Component | Technology | Responsibility |
| --- | --- | --- |
| Mobile client | React Native, TypeScript, Expo, Expo Router | User interaction, navigation, forms, camera/QR workflows, local sessions, and visualizations. |
| Application API | Node.js, Express, TypeScript | Validation, business rules, authorization, aggregation, file authorization, and versioned interfaces. |
| Authentication | Supabase Auth | Account creation, credential verification, password hashing, signed sessions, and user identity. |
| Relational data | Supabase PostgreSQL, Drizzle ORM/Kit | Durable application records, relationships, constraints, transactions, schema definitions, and migrations. |
| File storage | Private Supabase Storage buckets | Planting photos, observation evidence, submission evidence, and classroom learning materials. |
| Hosting/builds | Render and Expo Application Services (EAS) | HTTPS backend hosting and on-demand mobile development/preview builds. |

## Interaction model

![Static system architecture](diagrams/static-architecture.drawio.svg)

The client signs in with Supabase Auth and sends its access token to the API with each request. The API verifies the token, validates the request, checks permissions, and performs the operation.

For files, the API authorizes the request and issues a short-lived signed Storage URL. The client transfers the file directly to or from Storage over HTTPS, and the API records its metadata and relationships.

Harvest report uploads and downloads are transient requests to the authenticated API. The API parses incoming spreadsheets or produces the requested report without storing the file.

See [api.md](api.md) for the request, response, and error contract.

## Architectural constraints

- **Authorization lives in the API.** The mobile client may hide actions the user can't take, but the API must independently reject unauthorized requests.
- **All application data goes through the API.** The client talks directly to Supabase only for Auth and for file transfers using signed URLs the API issues.
- **Secrets stay on the backend.** The mobile app holds only public values: the Supabase URL, the publishable key, and the API's base URL. Database credentials and the Supabase secret (service-role) key exist only in backend configuration.
- **PostgreSQL is the source of truth.** Schema changes go through Drizzle schema definitions and committed migrations, never manual edits to a deployed database.
- **Files live in private Storage buckets.** PostgreSQL stores only file metadata and relationships.
- **Classrooms build on organizations.** A classroom belongs to an educational organization and groups its members and gardens. It reuses the organization's membership and permission model and never changes anyone's access to a garden.
- **Data formats:** dates are ISO 8601 strings with an explicit offset, identifiers are UUID strings, and quantities are a decimal value with an explicit unit.
- **Versioning:** application endpoints live under `/api/v1`. Breaking changes need a new version or a coordinated update of the mobile app — older app versions stay installed on users' phones. The `/health` check sits outside the versioned prefix.

## Deployment boundaries

The mobile application and backend are independently buildable and deployable. Render hosts the HTTPS backend, EAS produces mobile builds, and Supabase provides managed Auth, PostgreSQL, and Storage. Local, preview, and production environments use separate configuration and secrets.

The architecture favors a single backend service initially. New services should be introduced only when a measured scaling or ownership problem justifies the added operational complexity.

