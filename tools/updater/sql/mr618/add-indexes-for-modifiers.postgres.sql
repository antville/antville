-- Adds indexes for the modifiers of content and images. Without them, deleting an account
-- works, too, but every time the largest tables are read completely.
-- Run it once, best before the pull request "Keep content of others when deleting an account" is deployed.
-- (PostgreSQL; there are files for the other databases next to this one)

create index content_modifier_idx on content (modifier_id);
create index image_modifier_idx on image (modifier_id);
