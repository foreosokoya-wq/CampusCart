# CampusCart — Project Context

> Single source of truth for project vision, architecture, non-negotiable engineering principles, and milestone progress. Update this document whenever a meaningful architectural decision or milestone changes.

## 1. Vision & Problem Statement

Buying everyday essentials (food, stationery, toiletries, supplies) from a campus shop often wastes time: students walk over only to discover an item is out of stock, check prices, wait in a queue, or make a second trip later.

**CampusCart** is a digital ordering system that connects students with a campus retailer using real-time inventory, clear pricing, order tracking, and an AI-assisted ordering interface.

## 2. MVP Scope

- **Initial rollout:** ONE retailer in ONE school.
- **Ordering model:** **Guest ordering** — students browse and place orders without creating accounts, providing only their name and contact number at checkout. Optional student accounts may be added later while keeping guest ordering available.
- **Goal:** Build a small, working, reliable MVP that can be tested in a real campus environment and improved from real feedback.
- **Explicitly out of scope for MVP:** Student account registration/login, multi-retailer/multi-school UI, payment processing, advanced analytics, and complex AI workflows.

## 3. Target Users

### Students (Customers — Guest Ordering in MVP)
No account is required in the MVP. Students provide their name and contact number during checkout and track orders securely using a private tracking link/token issued at order confirmation.

Planned MVP capabilities:
1. Browse available products from the campus retailer.
2. Search for products.
3. Ask natural-language questions about products via a chatbot.
4. View real product availability and prices.
5. Add products to a shopping cart.
6. Submit orders (with explicit confirmation).
7. Receive order confirmations.
8. Check order status.
9. View estimated or retailer-confirmed collection times.

The student interface must be **simple, fast, and mobile-first**.

### Retailer (Administrator)
Private, authenticated dashboard with planned MVP capabilities:
1. Add new products.
2. Edit product details.
3. Set and update prices.
4. Update stock quantities.
5. View incoming orders.
6. Accept or reject orders.
7. Set preparation and collection information.
8. Mark orders as ready for collection.
9. Mark orders as collected.
10. View basic sales and order summaries.

The retailer dashboard is a **core product feature**, not an optional extra.

## 4. Role of AI & Safety Guardrails

AI makes ordering more natural — for example:
- *"Do you have notebooks? I need two and a blue pen."* → understands intent, queries real inventory, helps prepare a cart/order.
- *"How much would three notebooks and two pens cost?"* → retrieves authoritative prices and computes totals via deterministic application logic.

**AI must NEVER invent:**
- Product availability
- Stock quantities
- Product prices
- Order confirmations
- Collection times

Rules for AI integration:
- The database and backend are always the authoritative sources of truth.
- Calculations (totals, stock checks, reservations) run in reliable backend/database logic, never in the LLM.
- State-changing actions (especially order submission) always require explicit user confirmation.

## 5. Technology Stack & Architecture

| Layer | Choice | Status |
| --- | --- | --- |
| Frontend UI | React 19 + TypeScript | Installed (Milestone 1) |
| Build & Dev Tooling | Vite 8 | Installed (Milestone 1) |
| Linting | Oxlint | Installed (Milestone 1) |
| Database & Auth | Supabase (PostgreSQL + Auth + RLS) | Client configured; 4 core tables (`stores`, `products`, `orders`, `order_items`), initial RLS, indexes & triggers applied in Supabase; additive columns & RPCs pending |
| Backend / API Logic | Node.js services where needed | Planned |
| Automation & Notifications | n8n | Planned (Milestone 9) |
| Natural-Language Interface | AI API (server-side only) | Planned (Milestone 8) |

Development starts **locally first**; cloud deployment follows once the MVP is ready and tested.

## 6. Non-Negotiable Engineering Principles

1. **Database as source of truth** for products, prices, inventory, and orders.
2. **Reliable backend/database logic** handles all business-critical operations, never AI.
3. **Overselling protection** when multiple students order simultaneously (atomic stock checks/reservations).
4. **Transactional consistency** for order creation and inventory reservation.
5. **Strict role separation:** students must never access retailer-only features or data mutations.
6. **Proper authentication and authorization** for every retailer operation.
7. **No secrets in frontend code** — never expose privileged DB credentials or private AI/service API keys to the browser.
8. **Avoid unnecessary complexity** — prefer simple, proven patterns over premature abstraction.
9. **Readable code & documented decisions** — explain what changed, why, and any trade-offs.
10. **Incremental delivery** — build and verify one small milestone before moving to the next.

## 7. Development Philosophy

- Inspect existing code before making changes.
- Avoid rewriting working code unnecessarily.
- Make focused, reviewable changes.
- Avoid unnecessary dependencies.
- Do not implement unrequested features without discussing them first.
- Discuss significant architectural choices (trade-offs and options) before committing.
- Prefer a working, testable MVP over an elaborate, unfinished system.

## 8. Ordered MVP Priorities

1. **Project foundation** *(Complete)*
2. **Database design and Supabase integration** *(Complete for initial read-only catalogue & retailer auth — `.env.local` configured, 4 core tables + RLS + indexes + triggers live, 5 sample products loading cleanly from Supabase. Pending: additive columns & the 3 secure RPCs for checkout/tracking/order management.)*
3. **Product catalogue and inventory management** *(Complete — student read-only catalogue is active; authenticated retailers can resolve their owned store, view active and inactive products, add and edit products, update price and stock, and deactivate/reactivate products through RLS-protected Supabase operations.)*
4. **Retailer dashboard** *(In progress — email/password sign-in, session persistence via `onAuthStateChange`, owned-store verification, product-management CRUD, sign-out, and return-to-catalogue navigation implemented. Pending: order management.)*
5. Student catalogue and shopping cart *(Complete — search, category filtering, stock-aware cart, quantity controls, removal, empty/no-results/loading/error states, and NGN subtotal/total complete.)*
6. Order submission and order management *(In progress — guest checkout form, explicit confirmation, secure `place_order(...)` RPC migration, atomic stock reservation, tracking-token/hash design, and retailer incoming-order visibility implemented. Migration must be run manually in Supabase; status-transition RPC and public tracking remain pending.)*
7. Order status and collection information
8. Student-facing AI chatbot
9. n8n notifications and automation
10. Testing and deployment preparation

## 9. Architectural Decisions Log

| Date | Decision | Rationale |
| --- | --- | --- |
| 2026-12-21 | Single-retailer, single-school MVP | Keeps data model, auth, and testing focused so we can validate in one real environment first. |
| 2026-12-21 | React + TypeScript + Vite scaffold (no extra UI/state libraries yet) | Zero unnecessary dependencies for Milestone 1; fast HMR, strict TypeScript checking, and clean CSS foundation. |
| 2026-12-21 | Plain modular CSS over a CSS framework for now | Keeps the initial setup minimal and easy to understand; a styling system (e.g., Tailwind CSS) can be evaluated later if UI complexity warrants it. |
| 2026-12-21 | Oxlint (template default) | Ships pre-configured with Vite 8 template for fast linting with zero extra setup. |
| 2026-12-21 | Guest ordering for MVP (optional accounts later) | Removes sign-up friction so students can order immediately with just name and contact number. Schema retains a nullable `customer_id` on `orders` so optional student accounts can be added later without breaking guest orders. |
| 2026-12-21 | Fail-fast frontend Supabase client (`src/lib/supabase.ts`) | Validates `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` on import so misconfiguration surfaces clearly. Uses only the public anon key; no `service_role` key is ever placed in `VITE_*` variables. |
| 2026-12-21 | Currency `NGN` with `NUMERIC(12,2)` in naira | Matches local pricing directly (`price_naira`, `unit_price_naira`, `total_naira`) with exact decimal arithmetic in PostgreSQL. Authoritative totals stay server-side in SQL. |
| 2026-12-21 | Six order statuses (`pending`, `accepted`, `rejected`, `preparing`, `ready`, `collected`) | Covers the full pickup workflow without adding student self-cancellation complexity in MVP; stock is reserved at `pending` and restored atomically if rejected. |
| 2026-12-21 | Simple state-based view switching for catalogue vs retailer auth shell | Avoids adding a routing dependency for two views while keeping the retailer dashboard strictly gated behind an active Supabase session. Revisit routing when URL-based tracking (`/track/<token>`) is built. |
| 2026-12-23 | Direct RLS-protected retailer product CRUD | The dashboard resolves the authenticated user's owned `stores` row, then lists and mutates products using `store_id` plus Supabase RLS ownership policies. This keeps the MVP dependency-free and avoids unnecessary database RPCs for product management. |
| 2026-12-23 | Student catalogue cart kept in React state | The student cart is a frontend preparation experience with no database mutations or order submission. It uses active public catalogue products and caps quantities against displayed stock; authoritative availability and totals will be enforced by database logic when checkout RPCs are added. |
| 2026-12-23 | Secure guest checkout through `place_order(...)` RPC | Guest checkout sends store, customer details, product IDs and quantities only. PostgreSQL revalidates the store/cart, locks active product rows, recalculates totals, creates order history, reserves stock atomically, and stores only a SHA-256 tracking-token hash. The migration is intentionally manual and does not change existing table schemas. |
