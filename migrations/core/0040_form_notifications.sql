-- Store each receipt's published recipients and outcomes with the inquiry.
ALTER TABLE pane_messages ADD COLUMN notifications TEXT;
