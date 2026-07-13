-- Table-source form designer: add source_type and source_tables columns
ALTER TABLE cfg_gen_tables  ADD COLUMN IF NOT EXISTS source_type   VARCHAR(20) DEFAULT 'LIBRARY';
ALTER TABLE cfg_gen_tables  ADD COLUMN IF NOT EXISTS source_tables JSON        DEFAULT NULL;
ALTER TABLE cfg_gen_columns ADD COLUMN IF NOT EXISTS source_table  VARCHAR(100) DEFAULT NULL;
