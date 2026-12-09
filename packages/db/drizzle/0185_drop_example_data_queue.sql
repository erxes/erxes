-- Example data on onboarding is gone: its queue goes too, with any job still waiting in it.
SELECT core_queue.delete_queue('organization.example_data');
