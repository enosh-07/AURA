import { create } from 'zustand';
import {
  UserProfileData,
  MusicIdentityData,
  ProfileStats,
  ProfilePrivacySettings,
  ProfileExportData,
} from '../types/profile';
import { userProfileService } from '../services/userProfile.service';
import { useAuthStore } from './useAuthStore';

interface ProfileEditForm {
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string;
  bannerUrl: string;
  favoriteGenres: string[];
  favoriteArtists: string[];
  isPrivate: boolean;
  privacySettings: ProfilePrivacySettings;
}

interface ProfileStoreState {
  profile: UserProfileData | null;
  musicIdentity: MusicIdentityData | null;
  stats: ProfileStats | null;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  successMessage: string | null;
  activeTab: 'identity' | 'highlights' | 'edit' | 'privacy';

  editForm: ProfileEditForm;

  // Actions
  loadProfile: (userId?: string) => Promise<void>;
  setActiveTab: (tab: 'identity' | 'highlights' | 'edit' | 'privacy') => void;
  updateEditField: <K extends keyof ProfileEditForm>(key: K, value: ProfileEditForm[K]) => void;
  saveProfileChanges: () => Promise<boolean>;
  checkUsername: (username: string) => Promise<{ available: boolean; reason?: string }>;
  refreshMusicIdentity: () => Promise<void>;
  exportData: () => Promise<ProfileExportData>;
  resetTelemetry: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  clearFeedback: () => void;
}

const defaultPrivacy: ProfilePrivacySettings = {
  showListeningActivity: true,
  showTopArtists: true,
  showTopTracks: true,
  showLikedSongs: true,
  showPlaylists: true,
};

const initialEditForm: ProfileEditForm = {
  displayName: '',
  username: '',
  bio: '',
  avatarUrl: '',
  bannerUrl: '',
  favoriteGenres: [],
  favoriteArtists: [],
  isPrivate: false,
  privacySettings: defaultPrivacy,
};

export const useProfileStore = create<ProfileStoreState>((set, get) => ({
  profile: null,
  musicIdentity: null,
  stats: null,
  isLoading: false,
  isSaving: false,
  error: null,
  successMessage: null,
  activeTab: 'identity',
  editForm: initialEditForm,

  clearFeedback: () => set({ error: null, successMessage: null }),

  setActiveTab: (tab) => set({ activeTab: tab, error: null, successMessage: null }),

  loadProfile: async (userId?: string) => {
    set({ isLoading: true, error: null });
    try {
      const authUser = useAuthStore.getState().user;
      const targetId = userId || authUser?.id;

      const profile = await userProfileService.getProfile(targetId);
      if (!profile) {
        set({ isLoading: false, error: 'Could not load profile' });
        return;
      }

      const [identity, stats] = await Promise.all([
        userProfileService.getMusicIdentity(profile.id),
        userProfileService.getProfileStats(profile.id),
      ]);

      set({
        profile,
        musicIdentity: identity,
        stats,
        isLoading: false,
        editForm: {
          displayName: profile.displayName || profile.name || '',
          username: profile.username || '',
          bio: profile.bio || '',
          avatarUrl: profile.avatarUrl || '',
          bannerUrl: profile.bannerUrl || '',
          favoriteGenres: [...profile.favoriteGenres],
          favoriteArtists: [...profile.favoriteArtists],
          isPrivate: profile.isPrivate,
          privacySettings: { ...profile.privacySettings },
        },
      });
    } catch (err: any) {
      console.error('[useProfileStore] loadProfile error:', err);
      set({ isLoading: false, error: err?.message || 'Failed to load user profile' });
    }
  },

  updateEditField: (key, value) => {
    set((state) => ({
      editForm: {
        ...state.editForm,
        [key]: value,
      },
    }));
  },

  saveProfileChanges: async () => {
    const { profile, editForm } = get();
    if (!profile) return false;

    set({ isSaving: true, error: null, successMessage: null });
    try {
      const res = await userProfileService.updateProfile(profile.id, {
        displayName: editForm.displayName,
        username: editForm.username,
        bio: editForm.bio,
        avatarUrl: editForm.avatarUrl,
        bannerUrl: editForm.bannerUrl,
        favoriteGenres: editForm.favoriteGenres,
        favoriteArtists: editForm.favoriteArtists,
        isPrivate: editForm.isPrivate,
        privacySettings: editForm.privacySettings,
      });

      if (!res.success || !res.profile) {
        set({ isSaving: false, error: res.error || 'Failed to save profile' });
        return false;
      }

      set({
        profile: res.profile,
        isSaving: false,
        successMessage: 'Profile successfully updated',
      });
      return true;
    } catch (err: any) {
      set({ isSaving: false, error: err?.message || 'Unexpected error updating profile' });
      return false;
    }
  },

  checkUsername: async (username: string) => {
    const { profile } = get();
    return await userProfileService.checkUsernameAvailability(username, profile?.id);
  },

  refreshMusicIdentity: async () => {
    const { profile } = get();
    if (!profile) return;
    try {
      const identity = await userProfileService.calculateMusicIdentity(profile.id);
      const stats = await userProfileService.getProfileStats(profile.id);
      set({ musicIdentity: identity, stats });
    } catch (err) {
      console.warn('[useProfileStore] refreshMusicIdentity error:', err);
    }
  },

  exportData: async () => {
    const { profile } = get();
    const userId = profile?.id || 'guest';
    return await userProfileService.exportUserData(userId);
  },

  resetTelemetry: async () => {
    const { profile } = get();
    if (!profile) return;
    set({ isLoading: true });
    try {
      await userProfileService.resetListeningTelemetry(profile.id);
      await get().loadProfile(profile.id);
      set({ successMessage: 'Listening history and taste profile have been reset' });
    } catch (err: any) {
      set({ isLoading: false, error: err?.message || 'Failed to reset telemetry' });
    }
  },

  deleteAccount: async () => {
    const { profile } = get();
    if (!profile) return;
    await userProfileService.deleteAccount(profile.id);
  },
}));
