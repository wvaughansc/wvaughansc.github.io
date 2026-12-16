/* Public settings for the invite-only car tracker (v2).
   The key below is the Supabase publishable key. It is safe to keep in the page.
   Private data is protected by the signed-in user ID and the database access rules
   in supabase-setup.sql. Never put a secret or service-role key in this file. */
window.CAR_V2_CONFIG = {
  url: 'https://syjzsrtjxyowlbnlgetm.supabase.co',
  anonKey: 'sb_publishable_U-O6Gu45_DtPMMxUT6709A_ZJaUiN3b',
  table: 'car_tracker_state'
};
