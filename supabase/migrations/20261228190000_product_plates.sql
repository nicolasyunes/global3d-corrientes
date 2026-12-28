-- Placas laminadas de un producto del catálogo: se cargan una vez y el pedido
-- las copia a order_plates.
create table public.product_plates (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  file_name text not null,
  plate_index integer not null default 1 check (plate_index > 0),
  position integer not null default 0,
  -- Unidades del producto que salen de imprimir la placa una vez.
  units_per_plate integer not null default 1 check (units_per_plate > 0),
  print_seconds integer not null check (print_seconds > 0),
  grams numeric(8, 1) not null default 0 check (grams >= 0),
  printer_model text,
  filaments jsonb not null default '[]'::jsonb
    check (jsonb_typeof(filaments) = 'array'),
  thumbnail_path text,
  created_by uuid references public.operators (id) on delete set null,
  created_at timestamptz not null default now()
);
create index product_plates_product_id_idx on public.product_plates (product_id);
create index product_plates_created_by_idx on public.product_plates (created_by);

alter table public.product_plates enable row level security;
create policy product_plates_all
  on public.product_plates for all to authenticated using (true) with check (true);
revoke all on public.product_plates from anon;
