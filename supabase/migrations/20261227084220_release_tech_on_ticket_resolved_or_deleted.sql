-- Guarantee any BUSY technician returns to AVAILABLE immediately when their ticket is Resolved or Deleted
CREATE OR REPLACE FUNCTION public.release_technician_when_idle()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tech_id TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_tech_id := OLD.assigned_technician_id;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'Resolved' AND OLD.status IS DISTINCT FROM 'Resolved' THEN
      v_tech_id := COALESCE(NEW.assigned_technician_id, OLD.assigned_technician_id);
    ELSIF OLD.assigned_technician_id IS NOT NULL
      AND NEW.assigned_technician_id IS DISTINCT FROM OLD.assigned_technician_id THEN
      v_tech_id := OLD.assigned_technician_id;
    END IF;
  END IF;

  IF v_tech_id IS NOT NULL THEN
    UPDATE public.technicians t
    SET status = 'AVAILABLE'
    WHERE t.id = v_tech_id
      AND t.status = 'BUSY'
      AND NOT EXISTS (
        SELECT 1
        FROM public.service_tickets st
        WHERE st.assigned_technician_id = v_tech_id
          AND st.status IN ('Assigned', 'In_Progress')
      );
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.release_technician_when_idle() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_release_technician_on_ticket_delete ON public.service_tickets;
DROP TRIGGER IF EXISTS trg_release_technician_when_idle ON public.service_tickets;

CREATE TRIGGER trg_release_technician_when_idle
  AFTER DELETE OR UPDATE OF status, assigned_technician_id ON public.service_tickets
  FOR EACH ROW
  EXECUTE FUNCTION public.release_technician_when_idle();

UPDATE public.technicians t
SET status = 'AVAILABLE'
WHERE t.status = 'BUSY'
  AND NOT EXISTS (
    SELECT 1
    FROM public.service_tickets st
    WHERE st.assigned_technician_id = t.id
      AND st.status IN ('Assigned', 'In_Progress')
  );
