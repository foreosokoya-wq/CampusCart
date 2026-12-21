# CampusCart — Database Design & Schema Documentation (MVP)

> **Status:** Initial 4 tables, RLS policies, indexes, and `updated_at` triggers are **already created and executed in Supabase**.
> A read-only documentation copy of the applied column layout lives at [001_initial_schema_applied_reference.sql](file:///c:/Users/ASUS/Desktop/JavaScript/CampusCart/supabase/reference/001_initial_schema_applied_reference.sql) (**do not execute it again**).
>
> **Confirmed Decisions:**
> - **Currency:** `NGN` (naira)
> - **Price storage:** PostgreSQL `NUMERIC(12,2)` in naira
> - **Ordering model:** Guest checkout for MVP (nullable `orders.customer_id` reserved for future optional student accounts)
> - **Scale path:** One retailer initially (`stores` has 1 row); multi-retailer later adds more rows to `stores`
> - **Order statuses:** `pending`, `accepted`, `rejected`, `preparing`, `ready`, `collected`

---

## 1. Entity Relationship Overview (Existing Live Schema)

```mermaid
erDiagram
    stores ||--o{ products : "has"
    stores ||--o{ orders : "receives"
    orders ||--|{ order_items : "contains"
    products ||--o{ order_items : "referenced by"

    stores {
        uuid id PK
        uuid owner_user_id FK "auth.users(id)"
        text name
        text description
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    products {
        uuid id PK
        uuid store_id FK "stores(id)"
        text name
        text description
        text category
        numeric price_naira "NUMERIC(12,2)"
        integer stock_quantity
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    orders {
        uuid id PK
        uuid store_id FK "stores(id)"
        uuid customer_id FK "nullable auth.users(id)"
        text customer_name
        text customer_phone
        text order_reference UK
        text tracking_token_hash UK
        text status
        numeric total_naira "NUMERIC(12,2)"
        text collection_note
        timestamptz created_at
        timestamptz updated_at
    }

    order_items {
        uuid id PK
        uuid order_id FK "orders(id)"
        uuid product_id FK "products(id)"
        text product_name
        integer quantity
        numeric unit_price_naira "NUMERIC(12,2)"
        timestamptz created_at
    }
```

---

## 2. Actual Existing Tables (Already Executed in Supabase)

> Column names and `NUMERIC(12,2)` price types reflect the confirmed live schema. Because the original SQL was run directly in Supabase, always verify exact live constraint names, nullability, defaults, index names, and RLS policy predicates before applying additive `ALTER TABLE` or RPC migrations.

### 2.1 `stores`

Represents a campus retailer (initially 1 row).

| Column | Purpose / Type | Notes |
| --- | --- | --- |
| `id` | `uuid` (PK) | Store identifier. |
| `owner_user_id` | `uuid` (FK → `auth.users(id)`) | Authenticated retailer owner used for RLS authorization. |
| `name` | `text` | Public store display name. |
| `description` | `text` | Optional description shown to students. |
| `is_active` | `boolean` | Controls whether the store is visible/active. |
| `created_at` | `timestamptz` | Creation timestamp. |
| `updated_at` | `timestamptz` | Maintained by `updated_at` trigger. |

### 2.2 `products`

Inventory belonging to a store.

| Column | Purpose / Type | Notes |
| --- | --- | --- |
| `id` | `uuid` (PK) | Product identifier. |
| `store_id` | `uuid` (FK → `stores(id)`) | Owning store. |
| `name` | `text` | Product display name. |
| `description` | `text` | Optional details (size, brand, color). |
| `category` | `text` | Simple category label for filtering (e.g., `Stationery`, `Food`, `Toiletries`). |
| `price_naira` | `NUMERIC(12,2)` | Current authoritative price in naira (NGN). |
| `stock_quantity` | `integer` | Available stock count (must stay `>= 0`). |
| `is_active` | `boolean` | Soft-hide discontinued products instead of hard-deleting them. |
| `created_at` | `timestamptz` | Creation timestamp. |
| `updated_at` | `timestamptz` | Maintained by `updated_at` trigger. |

### 2.3 `orders`

One guest (or future signed-in student) order at a single store.

| Column | Purpose / Type | Notes |
| --- | --- | --- |
| `id` | `uuid` (PK) | Internal order identifier (never exposed in public tracking). |
| `store_id` | `uuid` (FK → `stores(id)`) | Store receiving the order. |
| `customer_id` | `uuid` (nullable FK → `auth.users(id)`) | Reserved for future optional student accounts; `NULL` for guest orders. |
| `customer_name` | `text` | **Private.** Guest student's name for pickup verification. |
| `customer_phone` | `text` | **Private.** Guest student's phone/WhatsApp number. |
| `order_reference` | `text` (unique) | Human-friendly pickup reference shown to student and retailer. |
| `tracking_token_hash` | `text` (unique) | SHA-256 hash of the private tracking token (raw token never stored). |
| `status` | `text` | One of: `pending`, `accepted`, `rejected`, `preparing`, `ready`, `collected`. |
| `total_naira` | `NUMERIC(12,2)` | Authoritative total in naira, calculated server-side inside the checkout transaction. |
| `collection_note` | `text` | Retailer pickup instructions or rejection reason. |
| `created_at` | `timestamptz` | Order creation timestamp. |
| `updated_at` | `timestamptz` | Maintained by `updated_at` trigger. |

### 2.4 `order_items`

Line items snapshot at the time an order is placed.

| Column | Purpose / Type | Notes |
| --- | --- | --- |
| `id` | `uuid` (PK) | Line item identifier. |
| `order_id` | `uuid` (FK → `orders(id)`) | Parent order. |
| `product_id` | `uuid` (FK → `products(id)`) | Referenced product (`ON DELETE RESTRICT` preserves history). |
| `product_name` | `text` | Snapshot of product name at order time. |
| `quantity` | `integer` | Units ordered (`> 0`). |
| `unit_price_naira` | `NUMERIC(12,2)` | Snapshot of `products.price_naira` at order time. |
| `created_at` | `timestamptz` | Creation timestamp. |

---

## 3. Order Lifecycle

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

- **Terminal states:** `rejected` and `collected` cannot transition further.
- Status transitions and stock restoration must execute inside a retailer-only PostgreSQL RPC (`update_order_status`), not via direct browser updates.

---

## 4. Guest Ordering & Inventory Protection Design

### Guest checkout flow (via future `place_order` RPC)
1. Student browses active products and builds a cart in the browser.
2. Student enters `customer_name` and `customer_phone` (plus optional note once added).
3. Frontend calls `place_order(...)` with **only** store ID, customer details, and `[{ product_id, quantity }]` — **never** prices or totals.
4. Inside one PostgreSQL transaction:
   - Validate store is active (and `accepting_orders = true` once added).
   - Validate cart (non-empty, positive integer quantities, no duplicate `product_id`s, sane per-line/per-order caps).
   - Lock target `products` rows with **`ORDER BY id FOR UPDATE`** (prevents deadlocks and overselling).
   - Verify each requested product exists in that store, is active, and has `stock_quantity >= quantity`.
   - Decrement `stock_quantity` atomically.
   - Copy authoritative `name` and `price_naira` into `order_items` and compute `total_naira` server-side using PostgreSQL `NUMERIC(12,2)` arithmetic.
   - Generate a unique human-friendly `order_reference` and high-entropy `tracking_token`; store only `sha256(tracking_token)` in `tracking_token_hash`.
   - Insert `orders` and `order_items` and return confirmation + raw `tracking_token` **once**.

### Private tracking flow (via future `get_order_tracking` RPC)
- Accepts `p_tracking_token`, hashes it with SHA-256, and matches `orders.tracking_token_hash`.
- Returns **only non-PII fields**: `order_reference`, `status`, `total_naira`, `collection_note`, timestamps, pickup/store info, and `order_items` (`product_name`, `quantity`, `unit_price_naira`, computed line total).
- **Never** returns `customer_name`, `customer_phone`, `customer_id`, internal `id`, or `tracking_token_hash`.

### Stock restoration on rejection (via future `update_order_status` RPC)
- Verifies caller owns the store (`stores.owner_user_id = auth.uid()`).
- Locks the order row `FOR UPDATE` and validates the transition.
- When transitioning `pending → rejected`, atomically adds each `order_items.quantity` back to `products.stock_quantity` (locking products in `ORDER BY product_id` order). Because `rejected` is terminal, stock cannot be double-restored.

### Note on `NUMERIC(12,2)` in TypeScript
- PostgreSQL `NUMERIC(12,2)` is authoritative for prices and totals.
- Do all authoritative calculations in PostgreSQL (and avoid floating-point accumulation bugs when displaying/formatting naira amounts on the frontend).

---

## 5. Security & RLS Model

Initial RLS policies are already enabled in Supabase. The intended access matrix is:

| Table | Role | Allowed Access |
| --- | --- | --- |
| `stores` | `anon` / public | Read active store display info only — **do not expose `owner_user_id`**. |
| `stores` | Retailer (`authenticated`) | `SELECT` / `UPDATE` where `owner_user_id = auth.uid()`. |
| `products` | `anon` / public | `SELECT` where `is_active = true` and store is active. |
| `products` | Retailer (`authenticated`) | `SELECT` / `INSERT` / `UPDATE` where caller owns `store_id`. No hard `DELETE` (use `is_active = false`). |
| `orders` | `anon` | **None directly.** Must use `place_order(...)` and `get_order_tracking(...)`. |
| `orders` | Retailer (`authenticated`) | `SELECT` own store's orders. Mutations go through `update_order_status(...)` RPC. |
| `orders` | Future student (`authenticated`) | *(Later)* `SELECT` where `customer_id = auth.uid()`. |
| `order_items` | `anon` | **None directly.** Accessed only through `place_order(...)` and `get_order_tracking(...)`. |
| `order_items` | Retailer (`authenticated`) | `SELECT` own store's order items. Immutable after creation (no `INSERT`/`UPDATE`/`DELETE`). |

---

## 6. Additional Columns & Protections Needed (Before Checkout & Order Management)

None of the existing tables need to be recreated. Below are the exact **additive** additions and security checks recommended next:

### 6.1 Additional columns (small additive `ALTER TABLE` changes)

| Table | Column | Type | Priority | Why it is needed |
| --- | --- | --- | --- | --- |
| `stores` | `accepting_orders` | `boolean NOT NULL DEFAULT true` | **Recommended before checkout** | Lets the retailer pause incoming guest orders when closed or busy without hiding the catalogue. |
| `stores` | `pickup_location` | `text` (nullable) | **Recommended before checkout** | Displayed on confirmation and tracking pages so students know where to collect. |
| `orders` | `estimated_collection_at` | `timestamptz` (nullable) | **Needed for retailer order mgmt** | Directly supports the MVP requirement to show estimated or retailer-confirmed collection times. |
| `orders` | `customer_note` | `text` (nullable) | Optional (nice for checkout) | Short guest note at checkout (e.g., `"Blue ink preferred"`). |
| `orders` | `accepted_at`, `rejected_at`, `ready_at`, `collected_at` | `timestamptz` (nullable) | **Recommended for order mgmt** | Gives accurate status timeline timestamps and supports basic sales/fulfilment reporting without an extra audit table. |
| `products` | `image_url` | `text` (nullable) | Defer until needed | Product images when ready; not required for MVP checkout. |
| `order_items` | `store_id` | `uuid` | Defer until multi-retailer | Optional composite FK `(order_id, store_id)` / `(product_id, store_id)` to enforce same-store items structurally; for single-store MVP, `place_order` validates the match. |
| `order_items` | `line_total_naira` | `NUMERIC(12,2)` (generated) | Optional | `GENERATED ALWAYS AS (unit_price_naira * quantity) STORED`. Can also be computed on the fly in RPCs/queries. |

### 6.2 Missing RPC functions (required before live checkout/order management)
1. **`place_order(...)`** — `SECURITY DEFINER`, executable by `anon, authenticated`.
2. **`get_order_tracking(p_tracking_token text)`** — `SECURITY DEFINER`, executable by `anon, authenticated`.
3. **`update_order_status(...)`** — `SECURITY DEFINER`, executable by `authenticated` only.

### 6.3 Security & integrity checks to confirm on existing database
- **No direct `anon` access** to `orders` or `order_items` (confirm zero policies/grants for `anon`).
- **No direct retailer `UPDATE` on `orders`** that could bypass `update_order_status(...)` (transition rules, timestamps, and stock restoration on rejection).
- **No direct `INSERT`/`UPDATE`/`DELETE` on `order_items`** (immutable history).
- **Protect `stores.owner_user_id`** from public `anon` reads (via a `public_stores` view or column-level `SELECT` grant).
- **No hard `DELETE` on `products`** referenced by orders (`ON DELETE RESTRICT` + archive with `is_active = false`).
- **Confirm `CHECK` constraints** exist for:
  - `products.price_naira >= 0`, `products.stock_quantity >= 0`
  - `order_items.quantity > 0`, `order_items.unit_price_naira >= 0`
  - `orders.total_naira >= 0`
  - `orders.status IN ('pending', 'accepted', 'rejected', 'preparing', 'ready', 'collected')`
  - Sensible trimmed length checks on `customer_name`, `customer_phone`, `collection_note` (and `customer_note` if added)
- **Confirm `UNIQUE` constraints** on `orders.order_reference`, `orders.tracking_token_hash`, and `order_items (order_id, product_id)`.
- **Confirm `ON DELETE` rules:** `RESTRICT` on `products.store_id`, `orders.store_id`, `order_items.product_id`; `SET NULL` on `orders.customer_id`.
- **RPC hardening when implemented:**
  - `SET search_path = public, pg_temp` on every `SECURITY DEFINER` function.
  - `REVOKE ALL ON FUNCTION ... FROM PUBLIC;` then explicit `GRANT EXECUTE` per intended role.
  - Confirm `pgcrypto` extension is available (typically under `extensions` in Supabase) for random tracking tokens and SHA-256 hashing.
  - Enforce per-order caps in `place_order` (e.g., max distinct items per order and max units per line) to limit guest-checkout stock-holding abuse.
