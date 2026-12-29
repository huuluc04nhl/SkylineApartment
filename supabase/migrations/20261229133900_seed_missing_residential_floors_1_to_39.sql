INSERT INTO public.floors (floor_number, floor_code, floor_name, floor_type, floor_function, units_count, condo_id)
SELECT
  gs AS floor_number,
  'T' || gs::text AS floor_code,
  'Tầng ' || gs::text || ' - Căn Hộ Cư Dân The Tropical' AS floor_name,
  'RESIDENTIAL' AS floor_type,
  'Khu căn hộ cư dân The Tropical (tầng ' || gs::text || ').' AS floor_function,
  21 AS units_count,
  1 AS condo_id
FROM generate_series(1, 39) AS gs
ON CONFLICT (floor_number) DO NOTHING;
