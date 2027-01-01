# NairaStock Academy — Product Architecture

## Product boundary

NairaStock Academy is being developed as one demonstration-first platform with four connected surfaces:

1. Public academy and programme discovery.
2. Student learning and portfolio practice.
3. CEO, administrator, finance and instructor workspaces.
4. Learning media and, when its infrastructure is provisioned, live classrooms.

The current application is an interim demonstration prototype, not the finished product or a production deployment. The latest directive calls for a clean-slate product rebuild; existing functionality is retained as audited reference until replacement workflows are implemented and tested. Real payments, market trading, email delivery, external identity and live classroom services are not configured and must remain clearly unavailable until implemented and verified.

## Current stack

- React, TypeScript and Vite for the browser application.
- FastAPI and Pydantic for the HTTP API and request validation.
- SQLAlchemy with SQLite for the local demonstration database.
- Browser bearer tokens backed by server-side session records.
- Private local filesystem media storage through a configurable adapter.

SQLite and the local media adapter are suitable only for local demonstration. Production deployment requires an approved database, private persistent media storage, HTTPS, managed secrets, and a reviewed migration and backup process.

## Application boundaries

### Frontend

- `src/main.tsx` mounts the React application and shared styles.
- `src/components/BrandLogo.tsx` uses an isolated transparent crop of the user-provided flyer logo across the public site, login and workspace navigation; the flyer itself remains untouched.
- `src/api.ts` owns the API base URL, bearer-token attachment and JSON requests.
- `src/pages/PublicWebsite.tsx` owns public programme discovery, the demonstration application, and public academy information. Package prices, benefits, promotion dates, programme settings, curriculum, articles, FAQs and published instructor profiles are loaded from the academy API.
- `src/features/website/SiteManagement.tsx` and `WebsiteContentEditor.tsx` provide role-protected administration of package prices/benefits, programme details, promotions and website content drafts/publications.
- The student video library in `src/App.tsx` groups authorized content by programme, course, module and lesson, and filters by persisted progress, bookmarks and completion. Playback position, private notes, bookmarks and completion are saved through the student video API.
- `src/App.tsx` currently contains authentication and role workspaces. It remains an extraction target; future changes should move features into focused page and domain modules rather than add unrelated workflows here.
- `src/styles.css` contains shared brand tokens and component styles. New UI should use the shared tokens and preserve keyboard focus, reduced-motion preferences, responsive layouts, and explicit loading/error/empty states.

Intended feature boundaries as the product is rebuilt:

- Public site and programme discovery.
- Authentication and role-aware application shell.
- Student learning, curriculum and progress.
- CEO/administration operations.
- Instructor tools.
- Learning-media management and playback.
- Stock-learning simulation.

Extract a boundary when its workflows are actively redesigned; do not split files mechanically or duplicate existing behavior.

### Backend

- `backend/app/auth.py` owns password hashing, server-side session checks, role guards and audit records.
- `backend/app/models.py` defines the current SQLAlchemy entities.
- `backend/app/main.py` owns application setup and legacy general routes; it currently contains more domain handlers than its target boundary.
- `backend/app/routes/academy_site.py` owns public academy/content serialization and validated, role-protected package, promotion, programme and website-content CRUD.
- `backend/app/video_routes.py` owns curriculum/video routes, authorization and playback/progress workflows.
- `backend/app/video_storage.py` contains the local media adapter.
- `backend/app/seed.py` creates fictional demonstration records.

Keep authorization, validation, and sensitive business rules on the server. The academy-site feature is the first extracted domain router; continue replacing the interim application with focused domains and migrate callers with tests rather than retaining duplicate workflows.

## Public programme configuration

The database-seeded offer reflects the user-provided academy flyer: a three-month online Stock Market & Investment Bootcamp, two sessions per week, Standard at ₦10,000 and Premium at ₦20,000 before a configurable 50% offer (₦5,000 and ₦10,000 during the current configured window ending 31 December 2026). Package benefits, campaign percentage/partner/window, schedule and selected programme copy are editable through the protected website-management interface. No bank, payment or contact details from the flyer are stored or displayed. The public page keeps the demonstration limitations visible: no real payments/trades and no integrated live classroom.

Curriculum themes, educational notes, FAQs and instructor profiles use published website-content records. Administrators can create drafts, edit, reorder, publish/unpublish and delete them; instructor profiles remain empty until an administrator enters verified information.

## Learning-media flow and constraints

Programme → Course → Module → Lesson → Video.

Video metadata and student progress are stored in relational records; binary files are stored outside the database. Playback uses short-lived user-bound signed URLs and rechecks authorization. The current local adapter stores original files only: it does not transcode, generate adaptive renditions, or provide a production object-storage service. Uploads must remain private; instructor recordings are drafts for administrator review and must never publish automatically.

An approved private storage service and a processing pipeline can be added behind the storage/processing boundaries. No paid provider, transcoder, or live-streaming service is assumed or enabled.

The student library only lists published, ready videos the student is authorized to access. Its programme/course/module/lesson grouping is derived from those server-filtered video records; lessons without published videos are not yet represented in the student curriculum.

## Trust and demonstration rules

- Backend role and video-access checks are authoritative; hiding a UI control is not authorization.
- Demo accounts and seed records are fictional and must remain labelled as such.
- Demo payment and portfolio operations are simulated; they do not contact a payment gateway or exchange.
- Dashboard visualizations must come from persisted records or be explicitly labelled illustrative. Do not label mock series as live data.
- Never expose storage credentials or unrestricted private media paths.
- Do not present classroom recording as consented or automatically publish recordings.

## Data evolution

The current startup code creates tables and applies a small set of SQLite compatibility alterations. It is not a production migration workflow. Before real data is used, introduce reviewed, versioned migrations, backups, and an explicit deployment process. Add new domain models only alongside their validated workflows and access rules.

## Delivery sequence

Follow the development order in the product directive: audit and architecture; design system; public site; authentication and permissions; student and curriculum workflows; CEO and media management; classroom infrastructure; remaining academic and business features; then demonstration-data validation, security, tests and deployment preparation.
