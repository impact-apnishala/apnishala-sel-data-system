-- Allow sessions to be recorded in advance without treating them as completed.
alter type public.delivery_status add value if not exists 'pre_scheduled' after 'rescheduled';
