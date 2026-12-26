# DrinkFlow

DrinkFlow is a web-based soft drink ordering and delivery management system for fictional local stores in Ipil, Zamboanga Sibugay, Philippines.

**Tagline:** Order Smart. Deliver Smooth.

## Community problem and SDG

For SDG 8 - Decent Work and Economic Growth, local soft drink distributors and stores often manage orders, inventory, and delivery schedules through manual records and separate messages. DrinkFlow centralizes product browsing, advance orders, approval, inventory, and delivery status.

All stores, addresses, personnel names, products, and orders use fictional sample information.

## Product photographs

The supplied Coca-Cola 250 mL, 500 mL, 1 L, and 1.5 L photographs are stored in `public/products/` and linked to matching variants. Other brands currently have no supplied product photos and show a branded “Photo unavailable” fallback; do not reuse a mismatched image.

Admins can upload, replace, or remove a product photo in product management. JPEG, PNG, and WebP images up to 5 MB are accepted and validated on both client and server. With Supabase configured, image files are stored in the public `product-images` Storage bucket and only the public image URL is saved on the existing product record. Image uploads are unavailable when Supabase Storage is not configured.

## Technology

- React 19 + Vite
- React Router
- Tailwind CSS
- Node.js + Express
- Supabase PostgreSQL
- Vercel deployment target

## MVP database

The database uses three main tables:

- `stores`
- `products`
- `orders`

The `orders.order_items` column is JSONB. Product IDs in JSONB do not have database foreign keys, so Express validates each referenced product and quantity, checks current availability, and derives package and price details from the server-side product record.

## API routes

- `GET /api/stores`, `POST /api/stores` — list stores and add a store as Admin
- `PATCH /api/stores` — edit a store, set verified coordinates, or deactivate it
- `GET /api/products`, `POST /api/products`, `PATCH /api/products`
- `GET /api/orders`, `POST /api/orders`
- `PATCH /api/orders/:id`
- `POST /api/ai/reorder-suggestions`
- `GET /api/admin/users`, `POST /api/admin/users`, `PATCH /api/admin/users/:id` — Admin-only Supabase Auth account management

The server also provides `GET /api/health`.
All other API routes require a valid Supabase access token and the appropriate trusted role.

## Application routes

The router renders one page component for the current path; it does not mount every role section and hide the rest.

- Admin: `/admin/overview`, `/admin/orders`, `/admin/products`, `/admin/inventory`, `/admin/stores`, `/admin/users`, `/admin/deliveries`, `/admin/reports`, `/admin/settings`
- Store Owner: `/store/overview`, `/store/catalog`, `/store/recommendations`, `/store/cart`, `/store/checkout`, `/store/orders`, `/store/tracking`, `/store/settings`
- Delivery Personnel: `/delivery/overview`, `/delivery/assignments`, `/delivery/history`, `/delivery/settings`

## Authentication and access

DrinkFlow has no demo login, automatic session, default account, or public registration flow. When Supabase Auth or the Express server is not configured, the UI shows a setup/connection error and protected API routes fail closed. `GET /api/health` is the only public API endpoint.

The browser uses Supabase email/password sign-in, persisted Supabase sessions, password recovery, and access tokens. Express verifies each token with Supabase and authorizes routes from trusted `app_metadata.role`; Store Owners also require `app_metadata.store_id`. Authorization never trusts editable browser storage or `user_metadata`.

### Secure initial Admin provisioning

1. Create the Supabase project and apply the migrations below.
2. In Supabase Auth settings, disable public sign-ups. Create or invite the intended first Admin through the Supabase Dashboard; do not publish a service-role key.
3. Configure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the server environment and `VITE_SUPABASE_URL` plus `VITE_SUPABASE_ANON_KEY` in the frontend environment.
4. Run `npm run provision:admin -- admin@example.com` with that existing Auth user's exact email. The server-only script sets the trusted `app_metadata.role=admin`; it does not create an Auth user or expose credentials.
5. Sign in with the invited Admin account, then invite Store Owner and Delivery accounts from Admin → Users. The Admin invitation route is authenticated and role-protected.

Admins can add stores from the Admin dashboard. Delivery personnel assignment is not persisted yet, so authenticated Delivery accounts see no unassigned orders and cannot update delivery statuses until a secure assignment workflow is implemented.

## Local setup

Requirements:

- Node.js 20 or newer
- npm
- Supabase project and Auth configuration (required to sign in or access protected APIs)

```powershell
npm install
npm run dev:all
```

Open `http://localhost:5173`. The backend runs at `http://localhost:3001`. Without valid Supabase configuration, the app intentionally remains on the setup screen; it does not offer fake accounts or unauthenticated data access.

Run separately if preferred:

```powershell
npm run dev
npm run dev:server
```

## Supabase setup

1. Create a Supabase project.
2. Run `server/migrations/001_drinkflow.sql`.
3. Run `server/migrations/002_seed.sql`.
4. Run `server/migrations/003_product_image_storage.sql` to create the public image bucket.
5. Copy `.env.example` to `.env`.
6. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for the Express server. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for browser sign-in; the anon key is public, but the service-role key must never be exposed in Vite variables or React code.
7. Run `server/migrations/004_store_coordinates.sql` to add optional verified store coordinates and store activation state.
8. Configure Supabase Auth email delivery and allow the app origin as a redirect URL for password reset and invitations.
9. Assign each Auth user's trusted `app_metadata.role` as `admin`, `store_owner`, or `delivery`; Store Owners also need `app_metadata.store_id`. Do not put authorization roles in editable `user_metadata`.
10. Leave `SUPABASE_PRODUCT_IMAGE_BUCKET` as `product-images` unless you created a bucket with another name, then restart `npm run dev:all`.
11. Run `server/migrations/005_reference_codes.sql` in the Supabase SQL editor. This adds unique, immutable `reference_code` fields to stores, products, and orders while preserving UUID primary and foreign keys. Admin, Store Owner, and Delivery account reference codes are stored as trusted Auth app metadata.

The migration does not add a database table.

Never expose `SUPABASE_SERVICE_ROLE_KEY` in React or `VITE_*` variables.

Supabase Auth email delivery and the redirect URL must be configured for invitations and password recovery. Keep public sign-ups disabled; assign the first Admin only through the server-side provisioning procedure above. Admin invitations and role changes use Supabase Auth Admin from Express.

## AI setup

Set `AI_API_KEY`, `AI_PROVIDER_URL`, and optionally `AI_MODEL` in server `.env`.

Set `AI_PROVIDER_URL` to an OpenAI-compatible chat-completions endpoint or to the provider base URL ending in `/v1`. The server appends `/chat/completions` to a base URL. `AI_API_KEY` is sent only as a server-side Bearer credential, and `AI_MODEL` selects the provider model. If the key or URL is absent, the app returns `source: "history"` with suggestions calculated from the authenticated store's actual order history.

The frontend never calls or receives an AI API key.

## VS Code workflow

Open the DrinkFlow folder in VS Code. Use `npm run dev:all` or run the frontend and server in separate terminals. Use `npm run lint` and `npm run build` before deployment.

## Testing

Use `api.http` with a REST client extension to test the API. Test invalid quantities, unknown products or stores, insufficient stock, duplicate approval, invalid transitions, and duplicate cancellation/restoration.

## Inventory workflow

Submitting an order creates `Pending` and does not change inventory.

Approval rechecks every item, deducts stock once, and sets `inventory_deducted` to true. Cancellation or rejection restores stock only if `inventory_deducted` is true, then resets the flag to false.

## Deployment

The repository includes a Vercel API function and rewrites so `/api/*` requests reach the existing Express app while Vite assets and SPA routes continue to work. Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PRODUCT_IMAGE_BUCKET`, and `FRONTEND_ORIGIN` as Vercel server variables. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as public build-time variables. Never set the service-role key with a `VITE_` prefix. Vercel local-disk uploads are disabled; Admin product-image uploads require Supabase Storage.

The Delivery map uses interactive OpenStreetMap tiles. Store markers appear only when Admin enters verified latitude and longitude; the fictional seed addresses intentionally have no coordinates. The app does not simulate live GPS or draw routes without valid route data.

## Interface refresh

The premium visual refresh keeps DrinkFlow's purple identity while using a calmer, more consistent layout: a deep-plum navigation rail, lighter workspace background, restrained purple actions, clearer page hierarchy, and more consistent card and form surfaces. The layout remains responsive for tablet and mobile widths. Existing routes, role navigation, API calls, and data workflows are unchanged by this styling update.

For security, keep your local `.env` file out of ZIP files and Git. Start from `.env.example` and enter fresh credentials in your local environment. If a service-role key was included in a previously shared archive, rotate it in Supabase before deploying.
