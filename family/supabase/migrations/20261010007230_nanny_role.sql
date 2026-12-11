-- The nanny is a Family carer (11 December). The app is about the baby: the "Home carer"
-- role (household staff who clock in and see the calendar, without the child's log) was set up
-- early and is no longer wanted. A nanny put on it could not log a feed, and the helper said so.
--
--  * family_carer is labelled "Family carer or nanny", so the role to pick is plain;
--  * home_carer is retired: hidden from the role picker and the roles page, kept in the table
--    so an old row or a custom permission set still resolves, and a home can bring it back;
--  * anyone still on home_carer, in every home, moves to family_carer. Their own photo
--    settings (photo_view, photo_save) are left as they are.

alter table public.roles add column if not exists retired boolean not null default false;

update public.roles
   set label = 'Family carer or nanny',
       description = 'Logs and views the child, uses the calendar and the chat. For the nanny, grandparents and relatives.'
 where id = 'family_carer';

update public.roles set retired = true where id = 'home_carer';

update public.members set role_id = 'family_carer' where role_id = 'home_carer';
