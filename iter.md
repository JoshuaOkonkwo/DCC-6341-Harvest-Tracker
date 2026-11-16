Global Setup & Infrastructure
List shared technical work that must be completed before or alongside feature development. Add, remove, or rename categories as appropriate for your project.
Component / Concern Task Description Dependencies / Notes
Project Management Create a single GitHub repository React Native mobile application and Express backend. Write a README file documenting the setup process and dependencies for developers. Configure a Jira project for backlog and sprint tracking and project board. Protect main by requiring changes to feature branches and pull requests, with approval from at least one other team member and passing CI checks. None. The CI Check requirement is enabled once CI is configured.
Frontend Initialize a React Native + TypeScript application using Expo and configure Expo Router. Project Management
Backend Initialize a Node.js + Express + TypeScript backend with base routing structure, environment configuration, and health check endpoint. Project Management
Database Configure Supabase PostgreSQL and Storage and set up Drizzle ORM and Drizzle Kit for schema management and migrations. Establish initial database migration and photo storage infrastructure. Backend
Authentication Configure Supabase Auth for email and password sign-in. Add the Supabase mobile client library to the mobile app for authentication and signup. Add backend middleware for verifying tokens on each request. Configure the backend to securely access Supabase services. Frontend, Backend, and Environments and Secrets Management
Environment and Secrets Management Configure local and deployed environment variables with secrets. Create env.example files. Frontend, Backend, Database, and Authentication setup.
Testing / Quality Configure TypeScript checking, linting, formatting, frontend tests, and backend tests. Frontend & Backend setup
CI Configure GitHub Actions to run tests, type checking, linting, formatting checks, and build checks on pull requests. Testing / Quality
Deployment Deploy the Express backend to Render and configure EAS for on-demand development and mobile builds. Frontend, Backend, Database, Authentication, Envionment and Secrets Management setup

Global Acceptance Criteria
• A new developer can clone the repository and follow documented set-up instructions to run both the mobile application and backend locally.
• The backend can securely access the configured Supabase PostgreSQL and storage.
• The database schema can be created using the project's migration/setup process.
• Automated validation commands can be run locally and in CI.
• The backend can be deployed to Render and accessed through HTTPS.
• Private credentials are securely managed and not exposed in the application or source control.
• The team can generate EAS development or preview builds on demand.
• Work is tracked in the Jira project, and the repository’s main branch cann only be changed through approved pull requests.
• CI runs automatically on every pull request.
• Backend’s health check endpoint responds locally and in deployment.
• The user can sign in from the mobile app and the backend reject requests without a valid access token.
• The photo storage bucket is private and can only be accessed with a URL issued by the backend.
Feature 1 — Personal Resource Management
Feature description: Allow users to maintain a single application account that gives them secure access to their personal data, allowing them to access account and organization specific agricultural resources. Through these mechanisms, they can either prevent other users from accessing their resources or control who can access them.

User Story 1
As a general user, I want to create an account that I can log in and out of so that my garden activity and contributions can be associated with me.
Component / Concern Task Description Dependencies
Frontend/UI Implement sign-up, login, and logout screens using email and password with form validation, loading states, and error feedback. Frontend Setup
Backend / Business Logic Add backend support for resolving authenticated users and associating authenticated users with their actions. This story’s schema, Authentication
Database Create the application user/profile schema and migration needed to store profile information. Database Setup
Security Ensure authenticated functionality and private account information cannot be accessed without a valid session. Authentication
Testing / Verification Add frontend and backend tests for account creation, valid/invalid login, logout, and unauthenticated access to protected functionality All tasks in this story

Acceptance Criteria
• A new user can create an account with an email and password
• An existing user can log in to access their account and log out to end the session.
• Invalid login attempts provide clear feedback without exposing sensitive information.
• Any garden or organization activity by a logged-in user stays associated with that user.
Important dependencies: Initial database schema, authentication foundation, frontend setup.

User Story 2
As a general user, I want to view a dashboard with my account resources so that I can easily navigate the app.
Component / Concern Task Description Dependencies
Frontend / UI Build the dashboard screen, resource sections, placeholder text for empty states, and navigation actions. Frontend setup
Backend / Business Logic Implement retrieval of appropriate data for an authenticated user’s dashboard from the database. This story’s schema, Account management setup
Database / Data Create the queries needed to retrieve user-owned garden beds, organizations a user belongs to, and any organization gardens they are authorized to access. Database setup and core schemas
Security / Privacy Ensure that resources returned are only resources that the current user has access to Account management setup
Testing / Verification Test that only the desired, user-specific resources are returned and that UI components navigate to the appropriate flows. All tasks in this story

Acceptance Criteria
• A logged-in user sees the gardens and organizations available to their account in the dashboard, with clear labels on what each resource is.
• A logged-in user can navigate from the dashboard to each displayed resource.
• Resources that the user does not have permission to access do not appear.
• In the absence of resources, placeholder text with a clear explanation of this fact should appear
Important dependencies: Account creation and data model setup for application objects such as organizations and gardens.

Feature 2 — Organization-based Garden Work
Feature Description: Allow users to collaborate on gardens through organizations while retaining their own individual account. Organizations may own shared agricultural resources and may optionally enable educational functionality.
User Story 1
As a user, I want to create an organization and control parameters such as whether it is educational and what its member limit is so that I can enable collaboration with other users on shared agricultural resources in a manner that best suits my desires.
Component / Concern Task Description Dependencies
Frontend / UI Create an organization setup flow that allows inputting organization parameters, including the educational organization option and member limits, with form validation and clear success/error feedback. Frontend Setup
Backend / Business Logic Implement organization creation and automatically establish the creating user as the organization manager in the database. This story’s schema, Database setup and authentication
Database / Data Create organization and organization membership schemas/migrations. Database setup
Security / Privacy Prevent unauthenticated users from creating or managing organizations. Authentication
Testing / Verification Test organization creation, choosing organization parameters, and enforcing authentication for organization creation. All tasks in this story

Acceptance Criteria
• An authenticated user can create an organization.
• An organization creator becomes a manager of an organization and can configure it.
• An organization may be configured to use educational functionality.
• A manager can set and change the organization’s member limit.
• Invalid or incomplete organization information is rejected with feedback.
Important dependencies: Authentication, database setup.

User Story 2
As an organization manager, I want to manage membership in my organization and manage member permissions so that I may control who may join my organization and ensure they have access to appropriate capabilities.
Component / Concern Task Description Dependencies
Frontend / UI Create an organization member and permission management interface, including creation of invites (as a join code or optionally expiring link), inviting members, removing members, assigning member roles, and controlling which resources members can access. Frontend setup
Backend / Business Logic Implement membership updates, role and permission changes, and permission validation. This story’s schema, Database setup and Authentication
Database / Data Create queries for membership, role and permission updates Membership schema
Security / Privacy Ensure only authorized organization managers can alter organization membership, permissions, or other protected settings. Authentication
Testing / Verification Test viewing members; creating, expiring, and revoking invite links and join codes; removing members and changing membership status; assigning roles and permissions; ensuring there is always at least one manager (now: the owner can't be removed or demoted); and enforcing only managers can control permissions. All tasks in this story

Acceptance Criteria
• An authorized manager can view the organization’s members
• An authorized manager can change an organization member’s resource access permissions.
• An authorized manager can assign each member a role: manager or member, and in educational organizations these are respectively named educator and student.
  Note (2026-11-10): the roles are now Manager, Contributor, and Viewer, or Educator, Student, and Viewer in educational organizations.
  Note (2026-11-12): every organization now uses Manager, Contributor, and Viewer. Educator and Student are a person's place in a class (Feature 8), not organization roles.
• An organization can have multiple managers, but the last manager cannot be removed or given a different role.
  Note (2026-11-10): overruled. Each organization has an owner, who can't be removed and must transfer ownership before leaving.
• An authorized manager can alter the membership status of other users in the organization.
• An authorized manager can set organization invitations to expire.
• Unauthorized users cannot manage an organization or access organization management interfaces.
• Permissions apply only within the relevant organization.
• Organization permissions are simple enough that a user can easily configure permissions, rather than providing granular control over every application action.
Important dependencies: Organization creation and authentication.

User Story 3
As a user, I want to join or leave an organization so that I can collaborate on the resources it makes available to me but stop collaboration on organizations that I don’t work with anymore.
Component / Concern Task Description Dependencies
Frontend / UI Create an organization join flow that allows accepting an invite link or inputting a join code, with clear error/success feedback, and an option to leave an organization. Organization creation
Backend / Business Logic Implement validation of a user’s authorization to join (based on invite expiry, revocation, and member limits) and creation of membership in the schema while preventing duplicate membership; implement leaving an organization. This story’s schema, database setup and authentication
Database / Data Add membership constraints to the database. Organization management
Security / Privacy Reject invalid or unauthorized join attempts and prevent users from taking actions outside the permissions the organizational manager gives them. Authentication
Testing / Verification Test organization joining, only joining when authorized, and preventing duplicate membership. Test that the last manager cannot leave an organization (now: the owner can't leave without transferring ownership) All tasks in this story

Acceptance Criteria
• An authenticated user can join an organization when authorized to do so.
• A user cannot have duplicate membership in the same organization
• Expired joining credentials are rejected clearly.
• Joining is rejected when the organization has reached its member limit.
• Joining an organization does not affect the user’s personal gardens.
• A member can access the organization resources they are authorized for, and lose access when they leave, are removed, or have their authorization is removed.
Important dependencies: Organization creation and organization management.

Feature 3 — Garden Management
Feature Description: Representing physical growing spaces and the crops planted within them to allow users to maintain an agricultural record.

User Story 1
As a grower, I want to create and manage gardens and garden bed objects so the application can neatly represent the organization of my physical growing spaces.
Component / Concern Task Description Dependencies
Frontend / UI Implement interfaces for creating, viewing, editing, deleting, and navigating gardens and garden beds with form validation; include deletion confirmation. Frontend setup
Backend / Business Logic Implement create, read, update, and delete operations for garden beds, including both personal and organization-owned beds. This story’s schema, Organization setup, Garden and bed database setup.
Database / Data Create garden and garden bed schemas/migrations. Database setups
Security / Privacy Restrict modification of shared garden beds according to the user’s permissions and completely restrict modification of personal gardens to only the garden’s owner. Authentication, organization management.
Testing / Verification Test personal and organizational gardens; creating, editing, and deleting gardens and beds; and authorization of access. All tasks in this story

Acceptance Criteria
• A user can create a personal garden, or an organizational garden when they have the appropriate permissions.
• A garden can contain one or more garden beds.
• A user can view and update gardens and beds they are authorized to manage
• Gardens may belong to an individual user or an organization.
• Deleting a garden or bed requires confirmation and also removes its plantings and their records.
• Unauthorized users cannot modify another user’s or organization’s protected garden records.
Important dependencies: Authentication and organization management.

User Story 2
As a grower, I want to create and edit a planting within a garden bed so that I can track a crop’s history.
Component / Concern Task Description Dependencies
Frontend / UI Implement the planting creation and editing interface including crop, date, quantity, variety tags, notes, photo upload and display, and form validation. Frontend setup
Backend / Business Logic Implement planting creation and editing and validation and associate plantings with the authenticated user, when a user has the permission to create plantings; include implementing photo upload, retrieval, and deletion. This story’s schema, Garden and beds backend logic
Database / Data Create the planting schema/migration and photo object storage, including photo metadata linked to the plantring and object storage. Gardens and beds schema
Security / Privacy Verify that the current user has permission to add or modify plantings in the selected bed. Authentication, organization management.
Testing / Verification Test planting creation and authorization. Garden bed implementation

Acceptance Criteria
• A user can create and edit a planting when they have the appropriate permissions.
• Crop, planting date, and quantity information are required inputs.
• A user can optionally include notes, variety tags, and a photo with a planting.
• Photos and other Planting information are only visible to users who can view the planting.
Important dependencies: Gardens and beds.

Feature 4 — Plant Growth Tracking
Feature Description: Record time-stamped observations and milestones of crops to visualize their progression.

User Story 1
As a grower, I want to track growth observations for Planting so I can track how my crops change over time.
Component / Concern Task Description Dependencies
Frontend / UI Implement the growth observation form with fields for measurements, counts, notes, and photos with form validation. Planting UI
Backend / Business Logic Implement log creation and validation attached to a specific planting. This story’s schema, Planting Creation
Database / Data Create growth observation schemas/migrations. Planting logic
Security / Privacy Ensure loggers have permission to log observations on the given planting Authentication, organization management
Testing / Verification Test log creation, invalid input, standard and custom units, photos, and unauthorized observations. All tasks in this story

Acceptance Criteria
• Authorized growers can add observations that are required to be stamped with a date and time.
• Observations can contain custom units, standard measurement units, counts, and optional photos.
• Observations are tied to a specific contributor.
• Invalid observations produce error messages with clear feedback.
Important dependencies: Plantings

User Story 2
As a grower, I want to track my plants’ growth stages so I can recognize and celebrate their progress from planting through harvest.
Component / Concern Task Description Dependencies
Frontend / UI Add the crop type (leafy green, fruiting, or root) and how it was started (seed or transplant) to the planting creation and editing interfaces. Show a timeline of the growth stages that apply on the planting screen, let authorized users mark a stage reached on a date or unmark one marked by mistake, and show a congratulation message when a stage is reached. Planting UI
Backend / Business Logic Determine which growth stages apply to a planting from its crop type and how it was started. Mark the stages leading up to a stage along with it, keep stage dates in order, and unmark later stages along with an unmarked one. Reach Planted and Crop Completed from the planting, and First Harvest and Continued Harvest from harvest records. Track which milestones each user has seen. This story’s schema, Planting logic
Database / Data Add the crop type and how it was started to plantings. Store reached milestones with their stage, date, and who recorded them, and which users have seen each milestone. Planting schema
Security / Privacy Verify that only users with permission to add milestones on the planting’s garden can mark or unmark stages, and that anyone who can view the planting can see its stages. Authentication, organization management
Testing / Verification Test which stages apply to each crop type and method, marking stages and the stages leading up to them, date order, unmarking, automatically reached stages, congratulations, and unauthorized changes. All tasks in this story

Acceptance Criteria
• A planting shows the growth stages that apply to its crop type and how it was started.
• Authorized users can mark a stage reached on a date, and the stages before it are marked with it.
• Stages marked by mistake can be unmarked.
• Planted, Crop Completed, and the harvest stages are reached automatically.
• Users see a congratulation message the first time they view a planting after a stage is reached.
Important dependencies: Plantings, Harvest records

User Story 3
As a grower, I want to visualize a planting’s growth over time against specific measurement metrics so that I can easily understand its progress.
Component / Concern Task Description Dependencies
Frontend / UI Implement growth charts and understandable labels, with selection of the growth unit that is being visualized and the timeline over which it is being visualized. Growth observation tracking UI
Backend / Business Logic Implement aggregation of observation records into the datasets required to create visualizations. This story’s schema, Growth observation backend logic
Database / Data Add queries for retrieving ordered observation data by planting and period. Growth observation schema
Security / Privacy Only include plantings and observations the current user can view Authentication logic, organization management logic
Testing / Verification Verify chart visualization, fetching correct aggregates, only observations in the selected unit are visualized (or appropriate convertible standard units), and unauthorized plantings are not charted. All tasks in this story

Acceptance Criteria
• Recorded growth can be visualized over time.
• Charted information can be chosen, including the unit being visualized and the time period over which it is visualized.
• Charts provide readable labels.
• A chart only aggregates observations recorded in a selected unit, excluding standard units that can be converted e.g. mm to cm.
Important dependencies: Planting growth observations

Feature 5 — Harvest Tracking and Analytics
Feature Description: Record harvest outcomes and enable comparing yields.

User Story 1
As a grower, I want to record a harvest’s date, quantity, and destination so that I can track the results and outcomes of a planting.
Component / Concern Task Description Dependencies
Frontend / UI Create harvest entry interface with date, unit, and optional fields listing the destination of the harvest, notes and photos, with form validation Planting management
Backend / Business Logic Implement harvest creation associated with a given planting and contributor when the current user is authorized to log harvests; allow plantings to be harvested multiple times This story’s schema, Planting backend logic
Database / Data Create the harvest schema/migration. Planting schema
Security / Privacy Verify harvest logging permissions on the relevant planting before accepting a user’s harvest log. Planting permission management
Testing / Verification Test harvest creation, validation, multiple harvests on one planting and authorization. All tasks in this story

Acceptance Criteria
• Authorized users can record harvests with quantity, date, and optionally the harvest’s use, photos, and notes.
• Date, quantity, and unit are recorded
• Planting can be harvested multiple times.
Important dependencies: Planting logic.

User Story 2
As a grower, I want to compare harvest yields with expected or previous yields so that I can identify potential issues or strengths in the way gardens are managed.
Component / Concern Task Description Dependencies
Frontend / UI Implement the yield-comparison interface showing the current yield, allowing selection of a baseline, and displaying the difference while enforcing compatible units. Include form validation and error feedback. Harvests UI
Backend / Business Logic Implement comparison calculations for differing yields, allowing manual expectations to be entered or fetching historical yields depending on the user’s choice. This story’s schema, Harvests logic
Database / Data Add query support for previous yields Harvests schema
Security / Privacy Only allow previous yields from harvests the user is currently permitted to view Authentication and organization management logic
Testing / Verification Test comparison calculations, form validation, unit compatibility, historical yield selection, and unauthorized harvests. All tasks in this story

Acceptance Criteria
• Current yield can be compared with either an expected yield or historical yield.
• The comparison uses one selected baseline, an expected yield or previous harvest.
• Only yields recorded in the same unit can be compared unless the unit is a standard convertible unit.
• Missing or incompatible data gives an error with feedback as opposed to undefined calculations.
Important dependencies: Harvest logging

Feature 6 — QR Garden Bed Access
Feature Description: Allow access to garden beds via scannable QR codes.

User Story 1
As a user, I want to access a garden bed by scanning a QR code so I can quickly access a digital record of a physical garden while providing a clear map between them via the garden bed.
Component / Concern Task Description Dependencies
Frontend / UI Implement QR generation display for printing and a QR scanning screen that opens the scanned bed. Garden bed setup
Backend / Business Logic Implement generation and resolution of stable bed identifiers used by QR links This story’s schema, Organization setup, Gardens and Beds logic
Database / Data Add persistent bed identifier data where required to maintain stable links. Gardens and Bed schema
Security / Privacy Apply normal bed viewing/editing permissions after QR resolution to prevent unauthorized bed access. Authentication, Gardens and Bed security
Testing / Verification Test valid and invalid QR identifiers, valid and invalid scans, identifier stability, and ensure proper authorization with QR use. All tasks in this story

Acceptance Criteria
• Users can create QR codes tied to a garden bed.
• Valid scans open the corresponding bed, while invalid scans appropriately reflect the error.
• QR identifiers are stable, being tied to the logical bed object and thus persisting after standard edits.
• Scanning does not bypass the user’s permissions on the bed.
Important dependencies: Gardens and Beds.

Feature 7 — Report and Spreadsheet Data Usage
Feature Description: Support exporting garden records to spreadsheet files and importing records from spreadsheets.

User Story 1
As a grower or educator, I want to import and export garden data into spreadsheets and other report formats so that I can share and visualize agricultural information outside the application.
Component / Concern Task Description Dependencies
Frontend / UI Implement import controls (spreadsheet type, report timeframe, format) and import controls (file selection, upload progress feedback, validation errors). Plantings, Observations, and HA
Backend / Business Logic Implement generation of CSV and XLSX exports, and parsing/validating imported files; persist the validated imports into the database. This story’s schema, Plantings logic, Observations logic, Harvest logic
Database / Data Add queries for exporting records by time period and inserting imported records. Plantings, Observations, and Harvests Schema
Security / Privacy Limit exported/imported data to resources that the user has permission to modify. Authentication, permission models
Testing / Verification Validate export functionality including export output, successful imports, invalid rows, duplicate/partial data cases, export period, and unauthorized access to the tracked resources. All tasks in this story

Acceptance Criteria
• Authorized users can export plantings, observations, and harvests as CSV or XLSX.
• Reports over specified valid periods can be generated.
• Exported values match stored records.
• Spreadsheet data can be imported, with clear user feedback when invalid.
• If any imported row is valid, nothing is imported and the error is reported.
• Rows that duplicate existing records are skipped and reported.
Important dependencies: Plantings, Observations, Harvest

Feature 8 — Educational Classrooms (Star Feature)
Feature Description: Allow educational organizations to organize collaborative agricultural activity in an educational setting, organizing students and tying their work to agricultural records.
Why this is the Star Feature: Aside from education about agriculture being the motivator for this project, a generic garden tracker doesn’t include much infrastructure for collaboration tailored toward educational work that directly updates logs. This feature provides this functionality, making this application ideal for classroom scenarios.
User Story 1
As an educator, I want to organize students into classrooms and associate shared garden resources with them so that I can manage classroom agricultural activity.
Component / Concern Task Description Dependencies
Frontend / UI Implement classroom creation within an educational organization, with resource assignment controls and classroom management pages. Educational organization UI
Backend / Business Logic Implement class creation/management and association of authorized gardens/beds with classrooms
This story’s schema, organization management logic, Gardens and Beds logic
Database / Data Create class schemas/migrations, with relationships to educators, students, and garden resources. Organization and Gardens and Beds schemas
Security / Privacy Validate educator permission to create classes and associate garden resources they are authorized to share. Accounts logic, organization management logic
Testing / Verification Test class creation, resource sharing, and resource management. All tasks in this story

Acceptance Criteria
• Authorized educators can create classes, unauthorized roles cannot.
• Approved garden resources can be associated with classes.
• Classes remain distinct within an organization
  Note (2026-11-12): a class groups people and the organization's whole gardens; it never gives anyone access. Only Managers create classes and choose their educators and gardens. Contributors and Managers can be educators.
Important dependencies: Organization membership management, Gardens and Beds
User Story 2
As a student, I want to join classrooms in an educational organization so I can participate in class educational activities.
Component / Concern Task Description Dependencies
Frontend / UI Implement the student class joining interface using an invite link or join code from an educator with clear error feedback, and an interface for educators to create and revoke invites. Classroom creation
Backend / Business Logic Implement validation of invites (including expiry and revoking) and of the student’s organization membership; create the class membership
This story’s schema, classroom logic, joining logic
Database / Data Add class invite and membership persistence, and a constraint against duplicate memberships. Classroom and Membership Management Schema
Security / Privacy Prevent unauthorized joins, including only allowing students to join classrooms when in an organization. Authentication and Organizations logic
Testing / Verification Test joining with a valid invite link or join code, duplicate membership, expired/revoked invites, and joining without organization membership. All tasks in this story

Acceptance Criteria
• Educators can create class invites as a link or join code, set them to expire, or revoke them.
• A member of an educational organization can join one of its classes with a valid invite link or join code.
• Organization and class membership is established in the database.
• Duplicate class membership is prevented.
• Invalid joins fail with clear feedback.
  Note (2026-11-12): class invites only work for people already in the organization; they never join anyone to it.
Important dependencies: Classroom and Joining

User Story 3
As an educator, I want to control student permissions to interact with classroom resources, so that I can control student interaction with the classroom environment.
Component / Concern Task Description Dependencies
Frontend / UI Implement classroom permission control interface. Classroom UI
Backend / Business Logic Implement enforcement of class-level permissions in operations related to classroom resources.
This story’s schema, Classrooms and Organization Membership Management logic
Database / Data Add schemas/migration for classroom permission configuration. Classroom schema
Security / Privacy Apply classroom permissions to any API calls for authorization. Authentication
Testing / Verification Test each allowed or denied action and ensure restriction/permissibility when appropriate. All tasks in this story

Acceptance Criteria
• Educators can configure classroom permissions.
• Permissions can control allowed actions such as creating or modifying shared garden resources like garden beds.
• Classroom permissions only apply to resources shared with that class, and general organization permissions still apply elsewhere.
• Students cannot perform any actions they do not have permission to perform
  Note (2026-11-12): classes don't give access to gardens, so classroom permissions cover class features (such as submissions), not garden resources. Garden access stays with organization roles and garden overrides.
Important dependencies: Classroom Joining, Organization Membership Managemnet.

User Story 4
As an educator, I want to create and assign classroom activities related to garden beds or plantings so that I can organize and track student activities.
Component / Concern Task Description Dependencies
Frontend / UI Implement activity creation and editing screens for a selected class with due date, instructions, requirements, assigned students, linked garden fields, and whether or not resubmission is allowed. Classroom UI
Backend / Business Logic Implement activity creation, editing, publishing, and validation of completion requirements for supported agricultural actions. This story’s schema, Clasroom joining logic, Classroom permissions logic, Planting’s logic
Database / Data Create activity schemas/migrations including the class, linked garden resource or planting, due date, instructions, status, completion requirements, resubmission configuration, and assigned students. Classroom, joining and Planting schemas
Security / Privacy Require educator permission in the selected class and prevent activities from being assigned to students outside the class. Authentication and classroom permission model
Testing / Verification Test activity creation and editing, linked resource validation, completion requirements, student assignments, publishing, invalid input, and unauthorized access. All tasks in this story

Acceptance Criteria
• Authorized educators can create, edit, and publish classroom activities.
• Activities can be assigned to the whole class or students in the selected class.
• Activities can reference a garden bed or planting shared with the class.
• Completion requirements specify required evidence, such as observations, measurements, or photos.
• An educator can choose whether an activity allows resubmission.
• Instructions, due dates, and completion requirements are displayed clearly.
• Invalid resources or students outside the class are rejected with clear feedback.
• Students can only access activities assigned to them.

Important dependencies: Classrooms, Classroom Joining, Classroom Permissions, and Plantings.
User Story 5
As a student, I want to submit garden records tied to classroom activities so that educators can review my participation in class educational activities.
Component / Concern Task Description Dependencies
Frontend / UI Implement assigned activity lists that allow students to create or select the required garden record, attach required evidence, and view submission status. Classroom activities and garden record interfaces
Backend / Business Logic Validate the assignment, student membership, and the activity’s completion requirements before linking a garden record and recording the submission. Mark submissions after the due date as late and allow resubmission only when the educator permits it. This story’s schema, activity implementation and garden record logic
Database / Data Create classroom activity submission schemas/migrations that associate the activity, student, linked garden records, evidence, submission time, and submission status. Classroom activity, Observations schema, Plantings schema
Security / Privacy Allow only assigned students to submit their own work and prevent submissions for unauthorized activities, users, or garden resources. Authentication, classroom permissions, and garden permissions
Testing / Verification Test valid submissions, missing required evidence, incorrect linked resources, unassigned students, repeated submissions (with/without permission),late submissions, status updates, and unauthorized access. All tasks in this story

Acceptance Criteria
• Assigned students can view activity instructions, due dates, and linked resources.
• Students can submit an authorized garden record that satisfies the activity requirements.
• Each submission is associated with the student, activity, garden record, and submission time.
• Incomplete submissions are rejected with clear feedback.
• A student can resubmit if the activity only if it allows resubmission or the student has received educator permission.
• Submissions after the due date are marked late.
• Unassigned or unauthorized students cannot submit.
• Educators can access completed submissions for their class.

Important dependencies: Activities, Observations, and Plantings

User Story 6
As an educator, I want to view my students' activity in classroom garden records so that I can monitor participation and progress.
Component / Concern Task Description Dependencies
Frontend / UI Implement an educator activity dashboard showing submitted, late, and missing statuses, with access to each student submission (and an option to allow resubmissions) and its linked garden record and evidence. Classroom activities and submissions
Backend / Business Logic Combine class rosters, activity assignments, due dates, and submissions to calculate participation status and retrieve student submission details.
This story’s schema, activity submission logic
Database / Data Add queries and indexes for retrieving activity assignments and submissions by class, student, status, and due date. Classroom activity and submission schemas
Security / Privacy Limit classroom progress information to authorized educators and prevent students or unrelated educators from viewing other students' records. Authentication and classroom permissions
Testing / Verification Test participation counts and statuses, new or changed submissions, class isolation, allowing resubmission, and unauthorized access. All tasks in this story

Acceptance Criteria
• Authorized educators can view participation for each classroom activity.
• Students are clearly marked as submitted, late, or missing.
• Educators can open a submission and inspect its contributor, linked resource, measurement, observation, and photograph.
• An educator can grant individual students permission to resubmit an activity.
• Only students and records belonging to the selected class appear.
• Participation summaries update when submissions are added or changed.
• Unauthorized users cannot access classroom progress information.

Important dependencies: Classroom Activities and Submissions
