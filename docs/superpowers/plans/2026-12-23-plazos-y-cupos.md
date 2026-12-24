# Plazos, cupos y máquinas: plan

**Especificaciones:** `../specs/2026-12-23-plazos-y-cupos-design.md` y
`../specs/2026-12-23-maquinas-design.md`

- [x] Migración `*_print_planning.sql` y `supabase/checks/print_planning_checks.sql`
- [x] Cálculo de plazos y lector de 3MF y G-code (`src/features/capacity/`)
- [x] Carga del pedido: tamaño, máquina, archivo laminado, fecha sugerida
- [x] Semana: ocupación, pedidos sin tamaño y edición de la capacidad
- [x] Hoy: cola por fecha límite de comienzo
- [x] Proyección: placas, "Sin asignar", filtro por entrega, previsión incompleta
- [x] Máquinas: recomendador y pantalla (`src/features/machines/`)
- [ ] Clasificar los pedidos abiertos (lo hace el taller)
- [ ] A las 2 o 3 semanas, ajustar horas por tamaño y uso con lo medido
