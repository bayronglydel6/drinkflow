# DrinkFlow Repair and Delivery Plan

## Existing system

DrinkFlow is a Vite/React 19 frontend with an Express 5 API and Supabase PostgreSQL/Auth/Storage. It preserves the existing purple visual theme and fictional sample data. Inventory quantities represent cases or crates.

## Main database tables

1. `stores`
2. `products`
3. `orders`

Supabase Auth app metadata stores account roles and store assignments; it does not add an authentication database table.

## Main API routes

- `/api/stores`
- `/api/products`
- `/api/orders`
- `/api/admin/users`
- Supporting routes: `/api/health` and `/api/ai/reorder-suggestions`

## Repair checklist

1. Add a sequence-permission migration for Supabase reference-code triggers.
2. Configure OpenAI-compatible AI chat completions through server environment variables.
3. Keep Add Product form state synchronous and reset it safely after a successful async submission.
4. Document the system plan, entity relationships, and example payloads.
5. Run the complete server test suite and production build.
6. Verify secrets, authentication, server-side validation, CORS, and API route protection.
7. Review `api.http` against the Express routes.
8. Verify Vercel rewrites and server environment configuration.

## Inventory rules

- Submission creates `Pending`; it does not deduct inventory.
- Approval deducts stock once and sets `inventory_deducted = true`.
- Rejection or cancellation of an approved order restores stock once.
- Repeating an approval or already-restored cancellation is rejected.

## Deployment sequence

1. Apply migrations in numeric order, ending with `006_sequence_permissions.sql`.
2. Configure frontend public Supabase variables and server-only Supabase variables.
3. Configure `FRONTEND_ORIGIN`, `AI_PROVIDER_URL`, `AI_API_KEY`, and `AI_MODEL` as server variables.
4. Provision the first Admin through the server script.
5. Run tests and the Vite production build.
6. Deploy the frontend and Express API function through Vercel.
