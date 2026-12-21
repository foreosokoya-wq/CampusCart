-- =============================================================================
-- CAMPUSCART — APPLIED INITIAL SCHEMA (REFERENCE ONLY)
-- =============================================================================
-- WARNING: DO NOT EXECUTE THIS FILE.
--
-- The four tables (`stores`, `products`, `orders`, `order_items`), their
-- initial RLS policies, indexes, and `updated_at` triggers have ALREADY been
-- created and executed in Supabase.
--
-- This file lives under `supabase/reference/` (NOT `supabase/migrations/`) so
-- it is never mistakenly run as a migration.
--
-- Accuracy note:
-- - Table names, column names, and `NUMERIC(12,2)` money types reflect the
--   confirmed live Supabase schema.
-- - Exact live constraint names, nullability, defaults, RLS policy bodies,
--   index definitions, and trigger function SQL were executed directly in
--   Supabase and are NOT reproduced verbatim here. Always inspect the live
--   database definitions before writing future additive `ALTER TABLE` or RPC
--   migrations.
-- =============================================================================

-- Currency: NGN (naira)
-- Price storage: NUMERIC(12,2) in naira
-- Ordering model: Guest checkout (nullable `orders.customer_id` for future auth)
-- Order statuses: pending, accepted, rejected, preparing, ready, collected

-- -----------------------------------------------------------------------------
-- 1. stores (already created in Supabase)
-- -----------------------------------------------------------------------------
CREATE TABLE public.stores (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
    name          text NOT NULL,
    description   text,
    is_active     boolean NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 2. products (already created in Supabase)
-- -----------------------------------------------------------------------------
CREATE TABLE public.products (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id       uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
    name           text NOT NULL,
    description    text,
    category       text NOT NULL DEFAULT 'General',
    price_naira    NUMERIC(12,2) NOT NULL CHECK (price_naira >= 0),
    stock_quantity integer NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
    is_active      boolean NOT NULL DEFAULT true,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. orders (already created in Supabase)
-- -----------------------------------------------------------------------------
CREATE TABLE public.orders (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id            uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
    customer_id         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    customer_name       text NOT NULL,
    customer_phone      text NOT NULL,
    order_reference     text NOT NULL UNIQUE,
    tracking_token_hash text NOT NULL UNIQUE,
    status              text NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'accepted', 'rejected', 'preparing', 'ready', 'collected')),
    total_naira         NUMERIC(12,2) NOT NULL CHECK (total_naira >= 0),
    collection_note     text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 4. order_items (already created in Supabase)
-- -----------------------------------------------------------------------------
CREATE TABLE public.order_items (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id         uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    product_id       uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
    product_name     text NOT NULL,
    quantity         integer NOT NULL CHECK (quantity > 0),
    unit_price_naira NUMERIC(12,2) NOT NULL CHECK (unit_price_naira >= 0),
    created_at       timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- Already applied directly in Supabase (exact definitions not stored locally):
--   - Row Level Security (RLS) enabled + initial policies on all 4 tables
--   - Indexes on key lookup/filter columns
--   - `updated_at` triggers
--
-- NOT YET IMPLEMENTED (to be delivered via future additive migration(s)):
--   - Optional/recommended columns (see DATABASE_DESIGN.md Section 6)
--   - `place_order(...)` SECURITY DEFINER RPC
--   - `get_order_tracking(...)` SECURITY DEFINER RPC
--   - `update_order_status(...)` SECURITY DEFINER RPC
-- =============================================================================
