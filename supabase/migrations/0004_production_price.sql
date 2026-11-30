-- Normal selling price per unit, so the Finance page can value a seller's daily sales.
alter table production add column if not exists unit_price double precision;
