-- Hàm dọn các jti thẻ cư dân đã hết hạn theo lô (LIMIT) để tránh phình bảng
CREATE OR REPLACE FUNCTION public.cleanup_expired_card_token_uses(p_limit integer DEFAULT 500)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  WITH expired AS (
    SELECT jti
    FROM public.card_token_uses
    WHERE expires_at < NOW()
    ORDER BY expires_at ASC
    LIMIT GREATEST(COALESCE(p_limit, 500), 1)
  )
  DELETE FROM public.card_token_uses u
  USING expired e
  WHERE u.jti = e.jti;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_expired_card_token_uses(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_card_token_uses(integer) TO service_role;

-- Đăng ký job pg_cron nếu extension pg_cron khả dụng trên Supabase project
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.unschedule('cleanup_expired_card_token_uses')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cleanup_expired_card_token_uses');

    PERFORM cron.schedule(
      'cleanup_expired_card_token_uses',
      '*/15 * * * *',
      'SELECT public.cleanup_expired_card_token_uses(1000);'
    );
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    -- Bỏ qua nếu môi trường Postgres không cấp quyền pg_cron; route /api/access/verify-card vẫn dọn kèm LIMIT.
    RAISE NOTICE 'pg_cron cleanup job skipped: %', SQLERRM;
END;
$$;
