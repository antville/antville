-- Adds the status of files, because deleted files stay as placeholders.
-- Run it once, before the pull request "Leave placeholders for deleted files" is deployed.
-- (MySQL/MariaDB; there are files for the other databases next to this one)

alter table file add column status varchar(50);
