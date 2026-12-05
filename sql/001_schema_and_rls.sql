-- BookEasy Multi-Tenant PostgreSQL Schema & Row-Level Security (RLS) Reference
-- Note: Runtime tables are provisioned via Drizzle ORM (`src/db/schema.ts`) on Cloud SQL PostgreSQL.
-- This file documents the equivalent SQL DDL indexes and RLS policies for PostgreSQL / Supabase deployments.

-- Enable RLS on all business-owned tenant tables
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE working_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE blocked_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

-- Example PostgreSQL session-variable tenant isolation policies
-- Application sets: SET LOCAL app.current_profile_id = '<uuid>';
--                   SET LOCAL app.current_role = '<role>';

CREATE POLICY tenant_businesses_select ON businesses
  FOR SELECT USING (
    status = 'active'
    OR current_setting('app.current_role', true) = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM business_members bm
      WHERE bm.business_id = businesses.id
        AND bm.profile_id::text = current_setting('app.current_profile_id', true)
        AND bm.is_active = true
    )
  );

CREATE POLICY tenant_customers_isolation ON customers
  FOR ALL USING (
    current_setting('app.current_role', true) = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM business_members bm
      WHERE bm.business_id = customers.business_id
        AND bm.profile_id::text = current_setting('app.current_profile_id', true)
        AND bm.is_active = true
    )
  );

CREATE POLICY tenant_appointments_isolation ON appointments
  FOR ALL USING (
    current_setting('app.current_role', true) = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM business_members bm
      WHERE bm.business_id = appointments.business_id
        AND bm.profile_id::text = current_setting('app.current_profile_id', true)
        AND bm.is_active = true
    )
  );
