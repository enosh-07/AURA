-- ==============================================================================
-- AURA Music Platform — User Profiles & Music Identity System Migration
-- Migration: 20261020000001_user_profiles_and_music_identity.sql
-- ==============================================================================

-- 1. Extend public.profiles with profile customization and privacy fields
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS banner_url TEXT,
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS favorite_genres TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS favorite_artists TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_private BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS privacy_settings JSONB DEFAULT '{"showListeningActivity":true,"showTopArtists":true,"showTopTracks":true,"showLikedSongs":true,"showPlaylists":true}'::jsonb;

-- Populate display_name from existing name if null
UPDATE public.profiles
SET display_name = name
WHERE display_name IS NULL;

-- Populate initial username from email if null
UPDATE public.profiles
SET username = lower(regexp_replace(split_part(email, '@', 1), '[^a-zA-Z0-9_]', '_', 'g')) || '_' || substr(id::text, 1, 4)
WHERE username IS NULL;

-- Create index on username
CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles(username);

-- ==============================================================================
-- 2. MUSIC IDENTITIES (Aggregated Listening Telemetry & Sonic Personality)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.music_identities (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  total_listening_seconds BIGINT DEFAULT 0 NOT NULL,
  total_completed_tracks INT DEFAULT 0 NOT NULL,
  total_skipped_tracks INT DEFAULT 0 NOT NULL,
  top_genres JSONB DEFAULT '[]'::jsonb NOT NULL,
  top_artists JSONB DEFAULT '[]'::jsonb NOT NULL,
  top_tracks JSONB DEFAULT '[]'::jsonb NOT NULL,
  listening_clock JSONB DEFAULT '{"morning":0,"afternoon":0,"evening":0,"night":0}'::jsonb NOT NULL,
  sound_personality TEXT DEFAULT 'Audiophile Explorer' NOT NULL,
  sound_personality_traits JSONB DEFAULT '["High Fidelity","Curious Discovery"]'::jsonb NOT NULL,
  weekly_summary JSONB DEFAULT '{}'::jsonb NOT NULL,
  monthly_summary JSONB DEFAULT '{}'::jsonb NOT NULL,
  last_calculated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Index for music identities
CREATE INDEX IF NOT EXISTS idx_music_identities_user ON public.music_identities(user_id);

-- Enable RLS on music_identities
ALTER TABLE public.music_identities ENABLE ROW LEVEL SECURITY;

-- Music identity RLS policies:
-- Public can view if profile is not private
DROP POLICY IF EXISTS "Public can view music identity of non-private profiles" ON public.music_identities;
CREATE POLICY "Public can view music identity of non-private profiles"
  ON public.music_identities FOR SELECT
  USING (
    (auth.uid() = user_id) OR
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = music_identities.user_id AND profiles.is_private = false
    )
  );

-- Owner can insert their own music identity
DROP POLICY IF EXISTS "Users can insert own music identity" ON public.music_identities;
CREATE POLICY "Users can insert own music identity"
  ON public.music_identities FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Owner can update their own music identity
DROP POLICY IF EXISTS "Users can update own music identity" ON public.music_identities;
CREATE POLICY "Users can update own music identity"
  ON public.music_identities FOR UPDATE
  USING (auth.uid() = user_id);

-- Owner can delete their own music identity
DROP POLICY IF EXISTS "Users can delete own music identity" ON public.music_identities;
CREATE POLICY "Users can delete own music identity"
  ON public.music_identities FOR DELETE
  USING (auth.uid() = user_id);

-- ==============================================================================
-- 3. PROFILES RLS POLICY REFINEMENT (Respect is_private)
-- ==============================================================================

-- Drop old broad policy if exists and create privacy-aware policy
DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles;

CREATE POLICY "Public profiles are viewable by everyone"
  ON public.profiles FOR SELECT
  USING (
    is_private = false OR auth.uid() = id
  );

-- Ensure users can update only their own profile
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- ==============================================================================
-- 4. UPDATE handle_new_user() TRIGGER
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  base_username TEXT;
  clean_username TEXT;
BEGIN
  -- Generate a clean base username
  base_username := lower(regexp_replace(
    COALESCE(NEW.raw_user_meta_data->>'preferred_username', split_part(NEW.email, '@', 1)),
    '[^a-z0-9_]', '', 'g'
  ));
  IF length(base_username) < 3 THEN
    base_username := 'listener';
  END IF;
  clean_username := base_username || '_' || substr(NEW.id::text, 1, 6);

  INSERT INTO public.profiles (
    id, email, name, display_name, username, avatar_url, banner_url, bio,
    favorite_genres, favorite_artists, is_private, privacy_settings
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    clean_username,
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200'),
    'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=1200&q=80',
    'Audiophile exploring soundscapes on AURA.',
    ARRAY['Lossless', 'Electronic', 'Ambient']::TEXT[],
    ARRAY[]::TEXT[],
    false,
    '{"showListeningActivity":true,"showTopArtists":true,"showTopTracks":true,"showLikedSongs":true,"showPlaylists":true}'::jsonb
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    name = COALESCE(EXCLUDED.name, public.profiles.name),
    display_name = COALESCE(public.profiles.display_name, EXCLUDED.display_name),
    avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url),
    updated_at = timezone('utc'::text, now());

  -- Initialize user_preferences
  INSERT INTO public.user_preferences (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  -- Initialize music_identities
  INSERT INTO public.music_identities (
    user_id, total_listening_seconds, total_completed_tracks, total_skipped_tracks,
    top_genres, top_artists, top_tracks, listening_clock, sound_personality, sound_personality_traits
  )
  VALUES (
    NEW.id, 0, 0, 0,
    '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
    '{"morning":0,"afternoon":0,"evening":0,"night":0}'::jsonb,
    'Audiophile Explorer',
    '["High Fidelity", "Acoustic Seeker"]'::jsonb
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
