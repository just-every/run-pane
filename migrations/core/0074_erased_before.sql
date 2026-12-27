-- Once a person is erased, their row among the stops has no address. When they wrote again and then said stop, the address
-- came back to the row, and nothing showed any more that an earlier person was erased. This keeps that, as a yes or no
-- without a name, address or day. The store sets it and not the Worker, so it also holds while an earlier release serves.
-- Who was erased here, by hash: email IS NULL OR erased_before=1. Where an address came back before this migration, the row
-- reads like any other stop. Nothing stored can tell the two apart, so nothing is guessed.
ALTER TABLE pane_stops ADD COLUMN erased_before INTEGER NOT NULL DEFAULT 0 CHECK(erased_before IN (0,1));
CREATE TRIGGER pane_stops_erased_before AFTER UPDATE OF email ON pane_stops WHEN OLD.email IS NULL AND NEW.email IS NOT NULL BEGIN
 UPDATE pane_stops SET erased_before=1 WHERE hash=NEW.hash;
END;
