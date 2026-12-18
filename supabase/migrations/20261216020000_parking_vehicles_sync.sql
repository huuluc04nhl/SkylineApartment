-- Sync resident vehicles (apartments.vehicles) and parking_slots (Hầm B1 & B2)
DELETE FROM public.parking_slots
WHERE slot_code IN ('Ô B2-A15', 'Khu B1-M88');

UPDATE public.apartments
SET vehicles = '[
  {"id":"veh-ch06-car","type":"CAR","plate":"51K-889.99","brand":"Mercedes-Benz GLC 300","cardNo":"RFID-B2-A15","slot":"B2-A15"},
  {"id":"veh-ch06-moto","type":"MOTORBIKE","plate":"59P1-886.79","brand":"Honda SH 160i","cardNo":"RFID-B1-M08","slot":"B1-M08"}
]'::jsonb
WHERE apt_code = 'CH-06';

UPDATE public.apartments
SET vehicles = '[
  {"id":"veh-ch01-car","type":"CAR","plate":"51H-642.18","brand":"Toyota Camry 2.5Q","cardNo":"RFID-B2-A02","slot":"B2-A02"},
  {"id":"veh-ch01-moto","type":"MOTORBIKE","plate":"59T2-415.20","brand":"Honda Lead 125","cardNo":"RFID-B1-M01","slot":"B1-M01"}
]'::jsonb
WHERE apt_code = 'CH-01';

UPDATE public.apartments
SET vehicles = '[
  {"id":"veh-ch03-moto","type":"MOTORBIKE","plate":"59X3-129.44","brand":"Yamaha Grande","cardNo":"RFID-B1-M03","slot":"B1-M03"}
]'::jsonb
WHERE apt_code = 'CH-03';

UPDATE public.apartments
SET vehicles = '[
  {"id":"veh-bs08ch04-car","type":"CAR","plate":"51K-310.55","brand":"VinFast VF8","cardNo":"RFID-B2-A04","slot":"B2-A04"},
  {"id":"veh-bs08ch04-moto","type":"MOTORBIKE","plate":"59G1-772.10","brand":"Honda Air Blade","cardNo":"RFID-B1-M04","slot":"B1-M04"}
]'::jsonb
WHERE apt_code = 'BS08-CH04';

UPDATE public.apartments
SET vehicles = '[
  {"id":"veh-bs08ch07-moto","type":"MOTORBIKE","plate":"59D2-508.91","brand":"Piaggio Vespa Sprint","cardNo":"RFID-B1-M07","slot":"B1-M07"}
]'::jsonb
WHERE apt_code = 'BS08-CH07';

UPDATE public.apartments
SET vehicles = '[
  {"id":"veh-bs09ch05-car","type":"CAR","plate":"51F-905.12","brand":"Mazda CX-5","cardNo":"RFID-B2-B05","slot":"B2-B05"}
]'::jsonb
WHERE apt_code = 'BS09-CH05';

UPDATE public.apartments
SET vehicles = '[
  {"id":"veh-bs09ch10-car","type":"CAR","plate":"51K-714.88","brand":"Hyundai SantaFe","cardNo":"RFID-B2-A10","slot":"B2-A10"},
  {"id":"veh-bs09ch10-moto","type":"MOTORBIKE","plate":"59C1-339.06","brand":"Honda Vision","cardNo":"RFID-B1-M10","slot":"B1-M10"}
]'::jsonb
WHERE apt_code = 'BS09-CH10';

UPDATE public.apartments
SET vehicles = '[
  {"id":"veh-bs10ch11-car","type":"CAR","plate":"51L-228.60","brand":"Kia Carnival","cardNo":"RFID-B2-B11","slot":"B2-B11"},
  {"id":"veh-bs10ch11-moto","type":"MOTORBIKE","plate":"59S1-664.15","brand":"Yamaha NVX","cardNo":"RFID-B1-M11","slot":"B1-M11"}
]'::jsonb
WHERE apt_code = 'BS10-CH11';

INSERT INTO public.parking_slots (
  id, slot_code, floor_number, vehicle_type, apartment_code,
  assigned_user_id, assigned_license_plate, rfid_card_code, status, monthly_fee
)
SELECT
  v.id, v.slot_code, v.floor_number, v.vehicle_type, v.apartment_code,
  v.assigned_user_id, v.assigned_license_plate, v.rfid_card_code, v.status, v.monthly_fee
FROM (
  VALUES
    ('slot-b2-a15', 'B2-A15', -2, 'CAR',        'CH-06',     'user-owner-1', '51K-889.99',  'RFID-B2-A15', 'OCCUPIED', 1200000),
    ('slot-b1-m08', 'B1-M08', -1, 'MOTORCYCLE', 'CH-06',     'user-owner-1', '59P1-886.79', 'RFID-B1-M08', 'OCCUPIED', 120000),
    ('slot-b2-a02', 'B2-A02', -2, 'CAR',        'CH-01',     'user-mai',     '51H-642.18',  'RFID-B2-A02', 'OCCUPIED', 1200000),
    ('slot-b1-m01', 'B1-M01', -1, 'MOTORCYCLE', 'CH-01',     'user-mai',     '59T2-415.20', 'RFID-B1-M01', 'OCCUPIED', 120000),
    ('slot-b1-m03', 'B1-M03', -1, 'MOTORCYCLE', 'CH-03',     'user-thanh',   '59X3-129.44', 'RFID-B1-M03', 'OCCUPIED', 120000),
    ('slot-b2-a04', 'B2-A04', -2, 'CAR',        'BS08-CH04', 'user-nam',     '51K-310.55',  'RFID-B2-A04', 'OCCUPIED', 1200000),
    ('slot-b1-m04', 'B1-M04', -1, 'MOTORCYCLE', 'BS08-CH04', 'user-nam',     '59G1-772.10', 'RFID-B1-M04', 'OCCUPIED', 120000),
    ('slot-b1-m07', 'B1-M07', -1, 'MOTORCYCLE', 'BS08-CH07', 'user-ha',      '59D2-508.91', 'RFID-B1-M07', 'OCCUPIED', 120000),
    ('slot-b2-b05', 'B2-B05', -2, 'CAR',        'BS09-CH05', 'user-tuan',    '51F-905.12',  'RFID-B2-B05', 'OCCUPIED', 1200000),
    ('slot-b2-a10', 'B2-A10', -2, 'CAR',        'BS09-CH10', 'user-huy',     '51K-714.88',  'RFID-B2-A10', 'OCCUPIED', 1200000),
    ('slot-b1-m10', 'B1-M10', -1, 'MOTORCYCLE', 'BS09-CH10', 'user-huy',     '59C1-339.06', 'RFID-B1-M10', 'OCCUPIED', 120000),
    ('slot-b2-b11', 'B2-B11', -2, 'CAR',        'BS10-CH11', 'user-linh',    '51L-228.60',  'RFID-B2-B11', 'OCCUPIED', 1200000),
    ('slot-b1-m11', 'B1-M11', -1, 'MOTORCYCLE', 'BS10-CH11', 'user-linh',    '59S1-664.15', 'RFID-B1-M11', 'OCCUPIED', 120000)
) AS v(id, slot_code, floor_number, vehicle_type, apartment_code, assigned_user_id, assigned_license_plate, rfid_card_code, status, monthly_fee)
JOIN public.floors f ON f.floor_number = v.floor_number
JOIN public.apartments a ON a.apt_code = v.apartment_code
JOIN public.users u ON u.id = v.assigned_user_id
ON CONFLICT (slot_code) DO UPDATE SET
  floor_number = EXCLUDED.floor_number,
  vehicle_type = EXCLUDED.vehicle_type,
  apartment_code = EXCLUDED.apartment_code,
  assigned_user_id = EXCLUDED.assigned_user_id,
  assigned_license_plate = EXCLUDED.assigned_license_plate,
  rfid_card_code = EXCLUDED.rfid_card_code,
  status = EXCLUDED.status,
  monthly_fee = EXCLUDED.monthly_fee;
