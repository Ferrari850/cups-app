-- Ziina's payment box shown inside the table page (embedded checkout), instead of sending the
-- customer to Ziina's own page. The box's address is kept with the table order so a reload of
-- the page shows the same payment again. Applied automatically by "Database update" on merge.
alter table public.table_orders add column if not exists payment_embed_url text;
