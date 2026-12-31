-- Adds the status of images, because deleted images stay as placeholders.
-- Run it once, before the pull request "Leave placeholders for deleted images" is deployed.
-- (MySQL/MariaDB; there are files for the other databases next to this one)

alter table image add column status varchar(50);
