-- Adds the date an account was last used. It starts with the date of the last modification,
-- which was updated with every login until now.
-- Run it once, before the pull request "Remember when an account was last used" is deployed.
-- (MySQL/MariaDB; there are files for the other databases next to this one)

alter table account add column accessed datetime;
update account set accessed = modified;
