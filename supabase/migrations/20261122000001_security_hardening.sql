-- ==============================================================================
-- AURA SECURITY HARDENING — SUPABASE POSTGRESQL RLS POLICIES
-- Migration Version: 20261122000001_security_hardening.sql
-- Description: Hardens profiles and sensitive table access in Supabase.
-- ==============================================================================

-- 1. PROFILES TABLE RLS HARDENING (MED-5)
-- Prevent unauthenticated public data scraping of user emails / profile data.
-- If the profiles table exists in public schema, enforce strict RLS.

DO $$
BEGIN
    IF EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'profiles'
    ) THEN
        -- Enable RLS
        ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

        -- Drop overly permissive public read policy if present
        DROP POLICY IF EXISTS "Public profiles are viewable by everyone." ON public.profiles;
        DROP POLICY IF EXISTS "Profiles are viewable by everyone" ON public.profiles;
        DROP POLICY IF EXISTS "Enable read access for all users" ON public.profiles;

        -- Only authenticated users can view basic public profile info
        CREATE POLICY "Authenticated users can read profiles"
            ON public.profiles FOR SELECT
            TO authenticated
            USING (true);

        -- Users can only modify their own profile
        DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
        CREATE POLICY "Users can insert their own profile"
            ON public.profiles FOR INSERT
            TO authenticated
            WITH CHECK (auth.uid() = id);

        DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
        CREATE POLICY "Users can update their own profile"
            ON public.profiles FOR UPDATE
            TO authenticated
            USING (auth.uid() = id)
            WITH CHECK (auth.uid() = id);
    END IF;
END $$;

-- 2. USER PREFERENCES TABLE RLS HARDENING
DO $$
BEGIN
    IF EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'user_preferences'
    ) THEN
        ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

        DROP POLICY IF EXISTS "Users can access own preferences" ON public.user_preferences;
        CREATE POLICY "Users can access own preferences"
            ON public.user_preferences FOR ALL
            TO authenticated
            USING (auth.uid() = user_id)
            WITH CHECK (auth.uid() = user_id);
    END IF;
END $$;
