-- Automatically release a BUSY technician back to AVAILABLE when their active ticket is deleted
CREATE INDEX IF NOT EXISTS idx_service_tickets_active_tech
  ON public.service_tickets (assigned_technician_id)
  WHERE status IN ('Assigned', 'In_Progress') AND assigned_technician_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.release_technician_on_ticket_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.assigned_technician_id IS NOT NULL THEN
    UPDATE public.technicians t
    SET status = 'AVAILABLE'
    WHERE t.id = OLD.assigned_technician_id
      AND t.status = 'BUSY'
      AND NOT EXISTS (
        SELECT 1
        FROM public.service_tickets st
        WHERE st.assigned_technician_id = OLD.assigned_technician_id
          AND st.status IN ('Assigned', 'In_Progress')
      );
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.release_technician_on_ticket_delete() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_release_technician_on_ticket_delete ON public.service_tickets;
CREATE TRIGGER trg_release_technician_on_ticket_delete
  AFTER DELETE ON public.service_tickets
  FOR EACH ROW
  EXECUTE FUNCTION public.release_technician_on_ticket_delete();

-- Repair any technicians currently stuck in BUSY with zero active Assigned/In_Progress tickets
UPDATE public.technicians t
SET status = 'AVAILABLE'
WHERE t.status = 'BUSY'
  AND NOT EXISTS (
    SELECT 1
    FROM public.service_tickets st
    WHERE st.assigned_technician_id = t.id
      AND st.status IN ('Assigned', 'In_Progress')
  );
