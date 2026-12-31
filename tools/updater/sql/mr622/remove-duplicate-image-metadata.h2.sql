-- Removes the duplicate `contentLength` and `description` rows of images
-- (H2; there are files for the other databases next to this one).
-- Run it once, after the pull request "Set the metadata of images only once"
-- has been deployed, and after making a backup of the `metadata` table.
--
-- Until then every uploaded image got a second row for these two values.
-- The app reads and writes the newer row (the one with the higher id), so the
-- older row is the stale one: for `contentLength` it holds the size of the
-- upload instead of the size of the stored file. The script prints how many
-- rows it deletes and then deletes every row of such a pair except the one
-- with the highest id. It may run for a while on a large table.

select m.name, count(*) as rows_to_delete
from metadata m
join (
  select parent_id, name, max(id) as keep_id
  from metadata
  where parent_type = 'Image'
    and name in ('contentLength', 'description')
  group by parent_id, name
  having count(*) > 1
) d on d.parent_id = m.parent_id and d.name = m.name
where m.parent_type = 'Image'
  and m.id < d.keep_id
group by m.name;

delete from metadata
where id in (
  select m.id
  from metadata m
  join (
    select parent_id, name, max(id) as keep_id
    from metadata
    where parent_type = 'Image'
      and name in ('contentLength', 'description')
    group by parent_id, name
    having count(*) > 1
  ) d on d.parent_id = m.parent_id and d.name = m.name
  where m.parent_type = 'Image'
    and m.id < d.keep_id
);
