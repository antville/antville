-- Removes the duplicate `contentLength` and `description` rows of images
-- (MySQL/MariaDB; there are variants for PostgreSQL and H2 next to this file).
-- Run it manually, in batches, after the pull request
-- "Set the metadata of images only once" has been deployed.
--
-- Until then every uploaded image got a second row for these two values.
-- The app reads and writes the newer row (the one with the higher id), so the
-- older row is the stale one: for `contentLength` it holds the size of the
-- upload instead of the size of the stored file. The script deletes every row
-- of such a pair except the one with the highest id.
--
-- Usage:
-- 1. Make a backup of the `metadata` table.
-- 2. Select the database, set the id range of the images (`parent_id`) below
--    and run the first two statements (the dry run). Both only read.
-- 3. If the numbers are plausible, run the delete statement for the same range.
-- 4. Continue with the next range until the highest image id is reached.
--    The `parent` index covers the range, so keep the batches moderate
--    (e.g. 50,000 ids), especially on a production database.

set @from = 0;
set @to = 50000;

-- Dry run 1: how many rows would be deleted, by name
select m.name, count(*) as rows_to_delete
from metadata m
join (
  select parent_id, name, max(id) as keep_id
  from metadata
  where parent_type = 'Image'
    and name in ('contentLength', 'description')
    and parent_id between @from and @to
  group by parent_id, name
  having count(*) > 1
) d on d.parent_id = m.parent_id and d.name = m.name
where m.parent_type = 'Image'
  and m.id < d.keep_id
group by m.name;

-- Dry run 2: a sample of the pairs (the row with the lower id is deleted)
select m.parent_id, m.name, group_concat(m.id order by m.id) as ids, group_concat(left(m.value, 20) order by m.id separator ' | ') as `values`
from metadata m
where m.parent_type = 'Image'
  and m.name in ('contentLength', 'description')
  and m.parent_id between @from and @to
group by m.parent_id, m.name
having count(*) > 1
limit 20;

-- Delete: keeps the row with the highest id of each pair
delete m
from metadata m
join (
  select parent_id, name, max(id) as keep_id
  from metadata
  where parent_type = 'Image'
    and name in ('contentLength', 'description')
    and parent_id between @from and @to
  group by parent_id, name
  having count(*) > 1
) d on d.parent_id = m.parent_id and d.name = m.name
where m.parent_type = 'Image'
  and m.id < d.keep_id;
