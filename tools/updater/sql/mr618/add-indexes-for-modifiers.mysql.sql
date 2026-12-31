-- Adds indexes for the modifiers of content and images. Without them, deleting an account
-- works, too, but every time the largest tables are read completely.
-- Run it once, best before the pull request "Keep content of others when deleting an account" is deployed.
-- (MySQL/MariaDB; there are files for the other databases next to this one)

create index modifier_id on content (modifier_id);
create index modifier_id on image (modifier_id);
