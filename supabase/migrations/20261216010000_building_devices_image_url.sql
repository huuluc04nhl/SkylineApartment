-- Add image_url column to building_devices and seed category photos
ALTER TABLE public.building_devices
ADD COLUMN IF NOT EXISTS image_url TEXT;

UPDATE public.building_devices
SET image_url = CASE
  WHEN category = 'Thang máy' THEN '/devices/elevator.jpg'
  WHEN category = 'Máy bơm' THEN '/devices/pump.jpg'
  WHEN category = 'Hệ thống PCCC' THEN '/devices/fire-safety.jpg'
  WHEN category = 'Trạm biến áp' THEN '/devices/transformer.jpg'
  WHEN category = 'Thông gió & Hút khói' THEN '/devices/ventilation.jpg'
  ELSE image_url
END
WHERE image_url IS NULL;
