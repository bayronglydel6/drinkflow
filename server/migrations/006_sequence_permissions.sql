-- Allow the Supabase service role used by the Express server to consume
-- the reference-code sequences while inserts run under trigger execution.

grant usage, select
  on sequence public.drinkflow_store_reference_seq,
             public.drinkflow_product_reference_seq,
             public.drinkflow_order_reference_seq
  to service_role;
