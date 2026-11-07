-- ==============================================================================
-- AURA RECOMMENDATION ENGINE — SUPABASE POSTGRESQL SCHEMA & RLS MIGRATION
-- Migration Version: 20261030000001_recommendation_system.sql
-- ==============================================================================

-- 1. LISTENING EVENTS TABLE
CREATE TABLE IF NOT EXISTS public.listening_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    track_id TEXT NOT NULL,
    canonical_track_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    event_timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
    session_id TEXT NOT NULL,
    position_ms BIGINT DEFAULT 0,
    duration_ms BIGINT DEFAULT 0,
    completion_percentage FLOAT DEFAULT 0.0,
    source_surface TEXT NOT NULL,
    recommendation_id UUID,
    event_metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for listening_events
CREATE INDEX IF NOT EXISTS idx_listening_events_user_time ON public.listening_events (user_id, event_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_listening_events_user_track ON public.listening_events (user_id, track_id);
CREATE INDEX IF NOT EXISTS idx_listening_events_user_type ON public.listening_events (user_id, event_type);
CREATE INDEX IF NOT EXISTS idx_listening_events_canonical ON public.listening_events (canonical_track_id);
CREATE INDEX IF NOT EXISTS idx_listening_events_recommendation ON public.listening_events (recommendation_id);

-- Enable RLS
ALTER TABLE public.listening_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can insert their own listening events"
    ON public.listening_events FOR INSERT
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can view their own listening events"
    ON public.listening_events FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own listening events"
    ON public.listening_events FOR DELETE
    USING (auth.uid() = user_id);


-- 2. USER TASTE PROFILES TABLE
CREATE TABLE IF NOT EXISTS public.user_taste_profiles (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    genre_preferences JSONB DEFAULT '{}'::jsonb,
    artist_affinities JSONB DEFAULT '{}'::jsonb,
    language_preferences JSONB DEFAULT '{}'::jsonb,
    mood_preferences JSONB DEFAULT '{}'::jsonb,
    audio_feature_preferences JSONB DEFAULT '{}'::jsonb,
    short_term_profile JSONB DEFAULT '{}'::jsonb,
    long_term_profile JSONB DEFAULT '{}'::jsonb,
    exploration_preference FLOAT DEFAULT 0.35,
    profile_version INTEGER DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.user_taste_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own taste profile"
    ON public.user_taste_profiles FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can upsert their own taste profile"
    ON public.user_taste_profiles FOR INSERT
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own taste profile"
    ON public.user_taste_profiles FOR UPDATE
    USING (auth.uid() = user_id);


-- 3. TRACK FEATURES CATALOG TABLE
CREATE TABLE IF NOT EXISTS public.track_features (
    canonical_track_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    artists JSONB NOT NULL DEFAULT '[]'::jsonb,
    album TEXT,
    genres JSONB NOT NULL DEFAULT '[]'::jsonb,
    languages JSONB NOT NULL DEFAULT '[]'::jsonb,
    tempo FLOAT,
    energy FLOAT,
    danceability FLOAT,
    valence FLOAT,
    acousticness FLOAT,
    instrumentalness FLOAT,
    loudness FLOAT,
    duration_ms BIGINT NOT NULL,
    release_date DATE,
    feature_source TEXT NOT NULL,
    confidence JSONB DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Public read-only catalog access
ALTER TABLE public.track_features ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated can view track features"
    ON public.track_features FOR SELECT
    TO authenticated
    USING (true);


-- 4. RECOMMENDATION IMPRESSIONS TABLE
CREATE TABLE IF NOT EXISTS public.recommendation_impressions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    recommendation_surface TEXT NOT NULL,
    canonical_track_id TEXT NOT NULL,
    recommendation_score FLOAT NOT NULL,
    ranking_version TEXT NOT NULL,
    reason_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
    shown_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    selected_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_rec_impressions_user_surface ON public.recommendation_impressions (user_id, recommendation_surface);
CREATE INDEX IF NOT EXISTS idx_rec_impressions_canonical ON public.recommendation_impressions (canonical_track_id);

ALTER TABLE public.recommendation_impressions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own impressions"
    ON public.recommendation_impressions FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own impressions"
    ON public.recommendation_impressions FOR INSERT
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update selected_at on their impressions"
    ON public.recommendation_impressions FOR UPDATE
    USING (auth.uid() = user_id);


-- 5. RECOMMENDATION FEEDBACK TABLE
CREATE TABLE IF NOT EXISTS public.recommendation_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    recommendation_id UUID NOT NULL,
    canonical_track_id TEXT NOT NULL,
    feedback_type TEXT NOT NULL, -- 'PLAYED', 'SKIPPED', 'LIKED', 'DISLIKED', 'SAVED', 'DISMISSED'
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rec_feedback_user ON public.recommendation_feedback (user_id);
CREATE INDEX IF NOT EXISTS idx_rec_feedback_recommendation ON public.recommendation_feedback (recommendation_id);

ALTER TABLE public.recommendation_feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own feedback"
    ON public.recommendation_feedback FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own feedback"
    ON public.recommendation_feedback FOR INSERT
    WITH CHECK (auth.uid() = user_id);
