-- Keep progress in the singleton so every chart miss reads one metadata row,
-- rather than counting the complete import log. Triggers also cover resumptions.
ALTER TABLE reference_sync ADD COLUMN imported_months INTEGER NOT NULL DEFAULT 0;
UPDATE reference_sync SET imported_months = (SELECT COUNT(*) FROM reference_imports) WHERE id = 1;
CREATE TRIGGER reference_import_added AFTER INSERT ON reference_imports BEGIN
  UPDATE reference_sync SET imported_months = imported_months + 1 WHERE id = 1;
END;
CREATE TRIGGER reference_import_removed AFTER DELETE ON reference_imports BEGIN
  UPDATE reference_sync SET imported_months = imported_months - 1 WHERE id = 1;
END;
