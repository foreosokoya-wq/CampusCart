# CampusCart — Proposed Database Design (MVP)

> **Status:** Proposal only — **do not execute SQL yet.** Review the schema, security model, and open decisions in Section 8 before we write Supabase migrations.

This design targets **Supabase (PostgreSQL)** and prioritizes correctness, security, and simplicity for a **single-retailer, guest-ordering MVP**, while keeping clean extension points for multiple retailers and optional student accounts later.

---

## 1. Entity Relationship Overview

```mermaid
erDiagram
    stores ||--o{ products : "has"
    stores ||--o{ orders : "receives"
    orders ||--|{ order_items : "contains"
    products ||--o{ order_items : "referenced by"

    stores {
        uuid id PK
        uuid owner_id FK "auth.users(id)"
        text slug UK
        text name
        text currency
        boolean is_active
        boolean accepting_orders
    }

    products {
        uuid id PK
        uuid store_id FK "stores(id)"
        text name
        text category
        integer price_cents
        integer stock_quantity
        boolean is_active
    }

    orders {
        uuid id PK
        uuid store_id FK "stores(id)"
        uuid customer_id FK "nullable auth.users(id)"
        text order_reference UK
        text tracking_token_hash UK
        text customer_name
        text customer_contact
        text status
        integer total_cents
        timestamptz estimated_collection_at
    }

    order_items {
        uuid id PK
        uuid order_id FK "orders(id)"
        uuid product_id FK "products(id)"
        text product_name_snapshot
        integer unit_price_cents
        integer quantity
        integer line_total_cents
    }
```

**How it scales cleanly later:**
- One retailer initially = **1 row in `stores`**. Multi-retailer later simply adds more rows to `stores`; `products` and `orders` already carry `store_id`.
- Guest ordering initially = `orders.customer_id` is `NULL`. Optional student accounts later populate `customer_id` from `auth.users(id)` while keeping guest orders working identically.
- Note on multiple staff per store later: the MVP uses `stores.owner_id` (one retailer login). If a shop later needs multiple staff accounts, we can add a `store_members` table without changing `products`, `orders`, or `order_items`.

---

## 2. Table Specifications

### 2.1 `stores`

Represents a campus retailer. Initially contains a single row.

| Column | Type | Nullable | Default | Constraints / Notes |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | No | `gen_random_uuid()` | **PK** |
| `owner_id` | `uuid` | No | — | **FK** → `auth.users(id)` (`ON DELETE RESTRICT`). Identifies the authenticated retailer owner for RLS. |
| `name` | `text` | No | — | `CHECK (char_length(btrim(name)) BETWEEN 2 AND 100)` |
| `slug` | `text` | No | — | **UNIQUE**. URL-safe identifier (e.g., `main-campus-shop`), `CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')`. |
| `description` | `text` | Yes | `NULL` | Short description shown to students. |
| `pickup_location` | `text` | Yes | `NULL` | e.g., `"Student Union, Ground Floor"`. |
| `currency` | `text` | No | `'USD'` *(confirm — see Section 8)* | ISO 4217 3-letter uppercase code: `CHECK (currency ~ '^[A-Z]{3}$')`. |
| `is_active` | `boolean` | No | `true` | Lets the store be hidden without deleting records. |
| `accepting_orders` | `boolean` | No | `true` | Quick pause switch when the shop closes or gets overwhelmed. |
| `created_at` | `timestamptz` | No | `now()` | |
| `updated_at` | `timestamptz` | No | `now()` | Maintained via `BEFORE UPDATE` trigger. |

**Indexes:**
- PK on `id`
- Unique index on `slug`
- Index on `owner_id` (speeds up retailer RLS checks)

---

### 2.2 `products`

Inventory belonging to a specific store.

| Column | Type | Nullable | Default | Constraints / Notes |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | No | `gen_random_uuid()` | **PK** |
| `store_id` | `uuid` | No | — | **FK** → `stores(id)` (`ON DELETE RESTRICT`). |
| `name` | `text` | No | — | `CHECK (char_length(btrim(name)) BETWEEN 1 AND 120)` |
| `description` | `text` | Yes | `NULL` | Optional details (size, brand, color). |
| `category` | `text` | No | `'General'` | Simple text category for MVP filtering (e.g., `Stationery`, `Food`, `Toiletries`). Avoids an extra `categories` table for now. |
| `price_cents` | `integer` | No | — | Stored in minor currency units (e.g., `250` = `$2.50`) to eliminate floating-point rounding bugs. `CHECK (price_cents >= 0)`. *(See Section 8 if you prefer `numeric(10, 2)`.)* |
| `stock_quantity` | `integer` | No | `0` | Hard database safeguard against overselling: `CHECK (stock_quantity >= 0)`. |
| `is_active` | `boolean` | No | `true` | Soft-hide/archive discontinued items instead of deleting them (preserves `order_items` history). |
| `image_url` | `text` | Yes | `NULL` | Optional product photo URL (e.g., Supabase Storage later). |
| `created_at` | `timestamptz` | No | `now()` | |
| `updated_at` | `timestamptz` | No | `now()` | Maintained via `BEFORE UPDATE` trigger. |

**Important composite key for cross-store integrity:**
- `UNIQUE (id, store_id)` — allows `order_items` (or a future check) to guarantee a line item's product actually belongs to the same store as the order. *(Simple alternative: enforce in the `place_order` transaction; keeping `UNIQUE (id, store_id)` is cheap and enforces it structurally too.)*

**Indexes:**
- PK on `id`
- Composite unique index on `(id, store_id)`
- Partial index on `(store_id, category, name) WHERE is_active = true` (fast student catalogue browsing & filtering)
- Index on `(store_id, stock_quantity)` (fast low-stock views in the retailer dashboard)

---

### 2.3 `orders`

One order placed by a guest student (or, later, an authenticated student) at a single store.

| Column | Type | Nullable | Default | Constraints / Notes |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | No | `gen_random_uuid()` | **PK** |
| `store_id` | `uuid` | No | — | **FK** → `stores(id)` (`ON DELETE RESTRICT`). |
| `customer_id` | `uuid` | **Yes** | `NULL` | **FK** → `auth.users(id)` (`ON DELETE SET NULL`). Reserved for future optional student accounts. Always `NULL` for guest orders. |
| `order_reference` | `text` | No | — | **UNIQUE**. Short, human-friendly reference shown to students and retailers at pickup (e.g., `CC-7K4M9P`, using unambiguous uppercase characters excluding `0/O/1/I`). |
| `tracking_token_hash` | `text` | No | — | **UNIQUE**. SHA-256 hex digest of a high-entropy random tracking token (e.g., 32 random bytes, base64url-encoded). The raw token is returned **once** on order creation and never stored in plaintext. |
| `customer_name` | `text` | No | — | **Private.** `CHECK (char_length(btrim(customer_name)) BETWEEN 2 AND 100)`. |
| `customer_contact` | `text` | No | — | **Private.** Phone/WhatsApp number for retailer follow-up: `CHECK (char_length(btrim(customer_contact)) BETWEEN 7 AND 25)`. |
| `status` | `text` | No | `'pending'` | `CHECK (status IN ('pending', 'accepted', 'rejected', 'preparing', 'ready', 'collected'))`. Uses `CHECK` instead of PostgreSQL `ENUM` because it is much easier to evolve in migrations. |
| `total_cents` | `integer` | No | — | Authoritative order total computed server-side from `order_items`: `CHECK (total_cents >= 0)`. |
| `currency` | `text` | No | — | Snapshot of `stores.currency` at order time: `CHECK (currency ~ '^[A-Z]{3}$')`. |
| `customer_note` | `text` | Yes | `NULL` | Optional short note from the student (e.g., `"Blue ink if available"`), `CHECK (char_length(customer_note) <= 300)`. |
| `collection_note` | `text` | Yes | `NULL` | Retailer-set pickup instructions or rejection reason, visible on the order tracking page. `CHECK (char_length(collection_note) <= 300)`. |
| `estimated_collection_at` | `timestamptz` | Yes | `NULL` | Retailer-confirmed or estimated pickup time. |
| `accepted_at` | `timestamptz` | Yes | `NULL` | Set when transitioning to `accepted`. |
| `rejected_at` | `timestamptz` | Yes | `NULL` | Set when transitioning to `rejected`. |
| `ready_at` | `timestamptz` | Yes | `NULL` | Set when transitioning to `ready`. |
| `collected_at` | `timestamptz` | Yes | `NULL` | Set when transitioning to `collected`. |
| `created_at` | `timestamptz` | No | `now()` | |
| `updated_at` | `timestamptz` | No | `now()` | Maintained via `BEFORE UPDATE` trigger. |

**Order lifecycle (valid status transitions):**

```mermaid
stateDiagram-v2
    [*] --> pending : Guest submits order (stock reserved)
    pending --> accepted : Retailer accepts
    pending --> rejected : Retailer rejects (stock restored)
    accepted --> preparing : Retailer starts packing
    accepted --> ready : Ready immediately (small orders)
    preparing --> ready : Packed & waiting for pickup
    ready --> collected : Student picks up order
```

- Terminal states: `rejected` and `collected` cannot transition further.
- Status transitions and timestamp updates should be enforced inside a retailer-only PostgreSQL function (e.g., `update_order_status`), not trusted from the browser.

**Indexes:**
- PK on `id`
- Unique index on `order_reference`
- Unique index on `tracking_token_hash`
- Composite unique index on `(id, store_id)` (supports same-store FK from `order_items` if desired)
- Index on `(store_id, status, created_at DESC)` (primary retailer dashboard queue query)
- Partial index on `customer_id WHERE customer_id IS NOT NULL` (future "My Orders" query for signed-in students)

---

### 2.4 `order_items`

Line items captured at the exact moment an order is placed.

| Column | Type | Nullable | Default | Constraints / Notes |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | No | `gen_random_uuid()` | **PK** |
| `order_id` | `uuid` | No | — | **FK** → `orders(id)` (`ON DELETE CASCADE`). |
| `store_id` | `uuid` | No | — | Denormalized from `orders` for structural same-store safety (see composite FKs below). |
| `product_id` | `uuid` | No | — | **FK** → `products(id)` (`ON DELETE RESTRICT`). Prevents deleting a product referenced by past orders (use `is_active = false` instead). |
| `product_name_snapshot` | `text` | No | — | Product name copied at order time so renaming a product never rewrites historical receipts. |
| `unit_price_cents` | `integer` | No | — | Authoritative price copied from `products.price_cents` inside the transaction: `CHECK (unit_price_cents >= 0)`. |
| `quantity` | `integer` | No | — | `CHECK (quantity > 0)`. |
| `line_total_cents` | `integer` | No | *(generated)* | `GENERATED ALWAYS AS (unit_price_cents * quantity) STORED`. Guarantees line totals can never drift out of sync with price × quantity. |
| `created_at` | `timestamptz` | No | `now()` | |

**Key constraints:**
- `UNIQUE (order_id, product_id)` — prevents duplicate rows for the same product inside a single order (cart merges quantities before submit; the RPC should also validate/reject duplicate `product_id` entries).
- Composite FK `(order_id, store_id)` → `orders(id, store_id)` and `(product_id, store_id)` → `products(id, store_id)` — guarantees at the database level that an order can **never** contain a product from a different store. *(Optional for single-store MVP, cheap insurance for multi-store later.)*

**Indexes:**
- PK on `id`
- Unique index on `(order_id, product_id)`
- Index on `product_id` (fast lookup when checking sales history or protecting deletes)

---

## 3. How Guest Ordering & Secure Tracking Work

Because students do not log in, we must carefully separate **who can place an order**, **who can view a human-friendly reference**, and **who can see private customer information**.

### Placing a guest order
1. Student browses active products (public read) and builds a cart in the browser (`localStorage` or React state).
2. At checkout, the student enters `customer_name`, `customer_contact`, and optional `customer_note`.
3. The frontend submits **only** `{ store_id, customer_name, customer_contact, customer_note, items: [{ product_id, quantity }] }` to a PostgreSQL RPC function `place_order(...)` (`SECURITY DEFINER`).
   - Prices and totals sent by the browser are **ignored** (never accepted as input).
4. Inside one database transaction, `place_order(...)`:
   - Checks the store exists, `is_active = true`, and `accepting_orders = true`.
   - Validates and reserves stock safely (see Section 4).
   - Computes authoritative `unit_price_cents`, `line_total_cents`, and `total_cents`.
   - Generates a unique human-friendly `order_reference` (e.g., `CC-7K4M9P`).
   - Generates a high-entropy `tracking_token` (32 cryptographically random bytes, URL-safe), stores **only** `sha256(tracking_token)` in `tracking_token_hash`.
   - Inserts into `orders` and `order_items`.
5. `place_order(...)` returns a safe confirmation payload **once**:
   - `order_reference`
   - `tracking_token` (used in the URL, e.g., `/track/<tracking_token>`, and saved in the student's browser storage if convenient)
   - `status` (`'pending'`)
   - `total_cents`, `currency`, `items` (name, quantity, unit price, line total), `pickup_location`

### Secure order tracking (no PII leaked)
- Public tracking calls `get_order_tracking(p_tracking_token text)` (`SECURITY DEFINER`).
- The function hashes `p_tracking_token` with SHA-256 and looks up `orders.tracking_token_hash`.
- If found, it returns **only non-PII status fields**:
  - `order_reference`, `status`, `currency`, `total_cents`
  - `store_name`, `pickup_location`
  - `estimated_collection_at`, `collection_note`
  - `created_at`, `accepted_at`, `rejected_at`, `ready_at`, `collected_at`
  - `items`: `product_name_snapshot`, `quantity`, `unit_price_cents`, `line_total_cents`
- It **never** returns `customer_name`, `customer_contact`, `customer_id`, internal `id`, or `tracking_token_hash`.
- Because `tracking_token` has 256 bits of entropy, an attacker cannot guess or enumerate another student's order even if they know sequential or short `order_reference` codes.
- **What if a student loses their tracking link?** They simply show their `order_reference` (or give their name/number) directly to the retailer at the shop counter. That keeps the MVP simple without needing SMS OTP or email verification.

### Future optional student accounts
- When optional accounts are added, authenticated requests pass `auth.uid()` into `place_order(...)`, which stores `customer_id = auth.uid()` while still supporting `NULL` for guests.
- A signed-in student can then view their own past orders via an RLS policy (`customer_id = auth.uid()`).

---

## 4. Inventory Protection & Overselling Prevention

Campus shops experience bursts (e.g., break time or right after lectures) where two students try to buy the last notebook at the exact same instant.

### Strategy: Reserve stock immediately inside an atomic transaction

When `place_order(...)` runs inside PostgreSQL:

1. **Deduplicate & validate input:** reject empty carts, `quantity <= 0`, duplicate `product_id`s, or excessive cart/quantity sizes (e.g., max 50 distinct items per order — helps prevent abuse).
2. **Lock target product rows in deterministic order (`ORDER BY id`):**
   ```sql
   SELECT id, name, price_cents, stock_quantity, is_active
   FROM products
   WHERE store_id = p_store_id
     AND id = ANY(v_product_ids)
   ORDER BY id
   FOR UPDATE;
   ```
   - `ORDER BY id` guarantees two concurrent transactions always lock rows in the same order, **preventing deadlocks**.
   - `FOR UPDATE` serializes concurrent orders touching the same product row.
3. **Verify existence, active flag, and stock:**
   - Every requested product must exist, belong to `p_store_id`, and have `is_active = true`.
   - For each item, verify `stock_quantity >= requested_quantity`. If any item lacks stock, raise an error — PostgreSQL rolls back the **entire** transaction so no partial order or partial stock deduction occurs.
4. **Deduct stock atomically:**
   ```sql
   UPDATE products
   SET stock_quantity = stock_quantity - v_item.quantity
   WHERE id = v_item.product_id
     AND stock_quantity >= v_item.quantity;
   ```
   - Even if the logic were ever refactored, the `stock_quantity >= v_item.quantity` predicate **and** the table's `CHECK (stock_quantity >= 0)` constraint make negative stock impossible.
5. **Insert `orders` and `order_items` in the same transaction** using the locked `name` and `price_cents` values from step 2.

### Restoring stock on rejection
- When the retailer rejects a `pending` order via a retailer-only RPC `update_order_status(p_order_id, 'rejected', p_note)`:
  - Lock the order row (`FOR UPDATE`).
  - Confirm the caller owns the order's store (`owner_id = auth.uid()`).
  - Confirm current status is `'pending'` (so rejecting twice can **never** double-restore stock).
  - Update `status = 'rejected'`, `rejected_at = now()`, `collection_note = p_note`.
  - Add each `order_items.quantity` back to `products.stock_quantity` in the same transaction (again locking products in `ORDER BY product_id` order).

> **Trade-off (worth knowing):** Reserving stock immediately at `pending` prevents the retailer from accepting two orders for the last item. The only downside is that spam/uncollected orders temporarily hold stock until the retailer rejects them. For a single campus shop with a human retailer reviewing orders, this is the cleanest, safest MVP model. Adding simple rate limiting (and/or a per-order item cap) mitigates spam risk.

---

## 5. Preserving Historical Prices & Data Integrity

- **Price changes:** `order_items.unit_price_cents` stores a snapshot of `products.price_cents` at checkout. Updating a product's price tomorrow never changes past orders or sales totals.
- **Line totals:** `order_items.line_total_cents` is a PostgreSQL generated column (`unit_price_cents * quantity`), so it is always exact.
- **Product renames:** `order_items.product_name_snapshot` preserves what the student actually ordered.
- **Product deletion:** `order_items.product_id` uses `ON DELETE RESTRICT`. Discontinued items are archived by setting `products.is_active = false`, never hard-deleted if referenced by orders.
- **Store deletion:** `products.store_id` and `orders.store_id` use `ON DELETE RESTRICT` to prevent accidental loss of order history.

---

## 6. Row Level Security (RLS) Plan

RLS will be **enabled on all 4 tables**, following a **deny-by-default** model.

| Table | Role | Operation | Policy / Access Method |
| --- | --- | --- | --- |
| `stores` | `anon` / `authenticated` | `SELECT` | Allowed only for `is_active = true` **via a public view or explicit column grant** so `owner_id` is not unnecessarily exposed. |
| `stores` | Retailer (`authenticated`) | `SELECT`, `UPDATE` | Allowed where `owner_id = auth.uid()`. (`INSERT`/`DELETE` controlled during store onboarding / admin setup.) |
| `products` | `anon` / `authenticated` | `SELECT` | Allowed only where `is_active = true` and parent store is active. |
| `products` | Retailer (`authenticated`) | `SELECT`, `INSERT`, `UPDATE` | Allowed where `EXISTS (SELECT 1 FROM stores s WHERE s.id = products.store_id AND s.owner_id = auth.uid())`. No hard `DELETE` policy (use `is_active = false`). |
| `orders` | `anon` | Direct table access | **NONE.** Guests cannot `SELECT`, `INSERT`, `UPDATE`, or `DELETE` `orders` directly. They must use `place_order(...)` and `get_order_tracking(...)`. |
| `orders` | Retailer (`authenticated`) | `SELECT` | Allowed where the caller owns `orders.store_id`. |
| `orders` | Retailer (`authenticated`) | `UPDATE` | **Via `update_order_status(...)` RPC** (validates allowed transitions, timestamps, and stock restoration on rejection). Direct `UPDATE` limited or revoked so stock invariants cannot be bypassed. |
| `orders` | Future student (`authenticated`) | `SELECT` | *(Later)* Allowed where `customer_id = auth.uid()`. |
| `order_items` | `anon` | Direct table access | **NONE.** Accessed only through `place_order(...)` and `get_order_tracking(...)`. |
| `order_items` | Retailer (`authenticated`) | `SELECT` | Allowed where the caller owns `order_items.store_id`. No direct `INSERT`/`UPDATE`/`DELETE` (items are immutable once placed). |

### RPC security checklist (when we implement migrations)
- Explicitly set `SET search_path = public, pg_temp` on every `SECURITY DEFINER` function.
- `REVOKE ALL ON FUNCTION ... FROM PUBLIC;` and grant `EXECUTE` only to the intended roles (`anon, authenticated` for `place_order` / `get_order_tracking`; `authenticated` only for `update_order_status`).
- Never return `customer_name`, `customer_contact`, or `tracking_token_hash` from any `anon`-accessible function.
- Note that `anon` key in Supabase is safe to use in the frontend **only because** RLS and carefully scoped RPCs guard every table. Never put the `service_role` key in frontend code.

---

## 7. Example Queries Supported Cleanly

- **Student catalogue:** Active products for a store, filtered by category, ordered by name (served by partial index on `(store_id, category, name) WHERE is_active = true`).
- **Retailer incoming order queue:** Pending/accepted/preparing/ready orders newest-first (served by `(store_id, status, created_at DESC)`).
- **Basic retailer sales summary:** Sum of `orders.total_cents` and count of orders where `status = 'collected'` within a date range (no extra analytics table required for MVP).
- **AI chatbot product lookups:** Read-only queries against `products` (name, category, `price_cents`, `stock_quantity`) and deterministic price calculation in backend logic.

---

## 8. Assumptions & Decisions Needing Your Approval

Before we create the Supabase migration SQL, please confirm your preferences on these points:

1. **Currency & price storage format**
   - *Proposal:* Store `currency` on `stores` (ISO code like `'USD'`, `'GBP'`, `'NGN'`, etc.) and store prices/totals as **integer minor units** (`price_cents`, `unit_price_cents`, `total_cents`) to avoid rounding errors.
   - *Questions:* Which currency will the initial campus retailer use? Are you happy with integer minor units (e.g., `250` = `$2.50`), or would you prefer `numeric(10, 2)`? (Note: if a currency doesn't use sub-units, we can name the column `price_minor` or keep `numeric(10, 2)`.)

2. **Contact number format**
   - *Proposal:* `customer_contact` is stored as trimmed `text` (7–25 characters) with a light length check so local and international formats work cleanly (e.g., phone or WhatsApp).
   - *Question:* Should we normalize/validate for a specific country format, or keep it flexible for the MVP?

3. **Order cancellation & stock hold on `pending`**
   - *Proposal:* Only the 6 requested statuses (`pending`, `accepted`, `rejected`, `preparing`, `ready`, `collected`). Stock is reserved when the order is placed (`pending`) and automatically restored if the retailer sets the order to `rejected`.
   - *Question:* Should we keep it at those 6 statuses (no student self-cancellation in MVP), and do you agree with reserving stock immediately at `pending`?

4. **Per-order abuse protection for guest checkout**
   - Because guests do not log in, someone could technically submit fake orders to tie up stock.
   - *Proposal:* For MVP, add sensible caps inside `place_order(...)` (e.g., max 20 units per product line, max 30 items per order) and let the retailer toggle `stores.accepting_orders = false` or reject fake orders. Later, when Node.js / Edge Functions / CAPTCHA are in place, we can add IP/phone rate limiting.
   - *Question:* Are simple quantity caps + retailer pause switch enough for the first pilot?

5. **Supabase setup choice**
   - *Question:* For Milestone 2 implementation, will you use a hosted Supabase project (cloud) or local Supabase CLI (requires Docker)?

6. **Cross-store composite foreign keys (`store_id` on `order_items`)**
   - *Proposal:* Include `store_id` on `order_items` with composite FKs so an order can never reference a product from a different store.
   - *Alternative:* Omit `store_id` from `order_items` to make the table slightly smaller and rely on `place_order(...)` to verify the store match. (Including it is only one column and guarantees integrity at the DB level.)

7. **Retailer editing orders**
   - *Proposal:* Orders and `order_items` are immutable after submission (only `status`, timestamps, `estimated_collection_at`, and `collection_note` change). If a student wants to change items, the retailer rejects the order and the student places a new one. This keeps MVP inventory accounting simple and auditable.
