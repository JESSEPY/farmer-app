-- Promote the existing admin@gmail.com Auth account.
-- Run this in the Supabase SQL Editor, not in the local terminal.

BEGIN;

-- Older databases may still allow only farmer and buyer roles.
ALTER TABLE public.profiles
DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
ADD CONSTRAINT profiles_role_check
CHECK (role IN ('farmer', 'buyer', 'admin'));

UPDATE public.profiles AS p
SET role = 'admin'
FROM auth.users AS u
WHERE p.id = u.id
  AND lower(u.email) = 'admin@gmail.com';

COMMIT;

-- Verify the promotion.
SELECT
  p.id,
  p.email,
  p.full_name,
  p.role,
  u.email AS auth_email
FROM public.profiles AS p
JOIN auth.users AS u ON u.id = p.id
WHERE lower(u.email) = 'admin@gmail.com';
