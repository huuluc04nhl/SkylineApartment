-- Đồng bộ tên hiển thị tài khoản quản trị về thương hiệu Skyline
UPDATE public.profiles
SET full_name = 'Ban Quản Lý Skyline'
WHERE role = 'ADMIN'
  AND (
    LOWER(TRIM(COALESCE(full_name, ''))) LIKE '%vinhomes%'
    OR TRIM(COALESCE(full_name, '')) = ''
  );

UPDATE public.users
SET full_name = 'Ban Quản Lý Skyline'
WHERE role = 'ADMIN'
  AND (
    LOWER(TRIM(COALESCE(full_name, ''))) LIKE '%vinhomes%'
    OR TRIM(COALESCE(full_name, '')) = ''
  );

UPDATE public.blocks
SET manager_name = 'Ban Quản Lý Skyline'
WHERE LOWER(TRIM(COALESCE(manager_name, ''))) LIKE '%vinhomes%';
