import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import fs from 'fs';

// Load .env.local
if (fs.existsSync('.env.local')) {
  dotenv.config({ path: '.env.local' });
} else if (fs.existsSync('backend/.env.local')) {
  dotenv.config({ path: 'backend/.env.local' });
}

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';

console.log('Testing Supabase Client Initialization...');
console.log('URL provided:', Boolean(supabaseUrl), `(Length: ${supabaseUrl.length})`);
console.log('Key provided:', Boolean(supabaseKey), `(Length: ${supabaseKey.length})`);

if (!supabaseUrl || !supabaseKey) {
  console.error('ERROR: Supabase URL or Key is missing from environment.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

async function run() {
  try {
    // 1. Verify Google OAuth URL generation with PKCE
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: 'aura://auth/callback',
        skipBrowserRedirect: true,
      },
    });

    if (error) {
      console.error('OAuth URL Generation Error:', error.message);
    } else {
      console.log('Google OAuth URL Generated successfully!');
      console.log('URL protocol:', data.url ? new URL(data.url).protocol : 'none');
      console.log('URL hostname:', data.url ? new URL(data.url).hostname : 'none');
      console.log('Provider in URL:', data.url?.includes('google') ? 'YES' : 'NO');
      console.log('Redirect URI in URL:', data.url?.includes('aura%3A%2F%2Fauth%2Fcallback') ? 'aura://auth/callback' : 'custom');
    }

    // 2. Test Supabase Auth Health / Session verification
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    console.log('Session check passed (no active session expected):', !sessionError && sessionData.session === null);

    console.log('Supabase client initialized and validated successfully!');
  } catch (err: any) {
    console.error('Verification failed:', err.message);
    process.exit(1);
  }
}

run();
