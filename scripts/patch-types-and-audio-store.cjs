const fs = require('fs');

// 1. Update src/types/audio.ts
const audioTypesPath = 'C:/Users/benos/Desktop/AURA-Mobile/src/types/audio.ts';
let audioTypes = fs.readFileSync(audioTypesPath, 'utf8');
if (audioTypes.includes("export type FullPlayerTab = 'artwork' | 'live-lyrics';")) {
  audioTypes = audioTypes.replace(
    "export type FullPlayerTab = 'artwork' | 'live-lyrics';",
    "export type FullPlayerTab = 'artwork' | 'live-lyrics' | 'recommended';"
  );
  fs.writeFileSync(audioTypesPath, audioTypes, 'utf8');
  console.log('Updated src/types/audio.ts FullPlayerTab');
} else {
  console.log('src/types/audio.ts FullPlayerTab already updated or not matched');
}

// 2. Update src/stores/useUIStore.ts
const uiStorePath = 'C:/Users/benos/Desktop/AURA-Mobile/src/stores/useUIStore.ts';
let uiStore = fs.readFileSync(uiStorePath, 'utf8');
uiStore = uiStore.replace(
  "fullPlayerTab: 'artwork' | 'live-lyrics';",
  "fullPlayerTab: 'artwork' | 'live-lyrics' | 'recommended';"
);
uiStore = uiStore.replace(
  "setFullPlayerTab: (tab: 'artwork' | 'live-lyrics') => void;",
  "setFullPlayerTab: (tab: 'artwork' | 'live-lyrics' | 'recommended') => void;"
);
fs.writeFileSync(uiStorePath, uiStore, 'utf8');
console.log('Updated src/stores/useUIStore.ts FullPlayerTab');

// 3. Update src/stores/useAudioStore.ts
const audioStorePath = 'C:/Users/benos/Desktop/AURA-Mobile/src/stores/useAudioStore.ts';
let audioStore = fs.readFileSync(audioStorePath, 'utf8');

// Fix the black screen auto-open bug: default autoOpenPlayer to false!
if (audioStore.includes('const shouldOpen = options?.autoOpenPlayer ?? true;')) {
  audioStore = audioStore.replace(
    'const shouldOpen = options?.autoOpenPlayer ?? true;',
    'const shouldOpen = options?.autoOpenPlayer ?? false;'
  );
  console.log('Fixed autoOpenPlayer in useAudioStore.ts (now defaults to false)');
}

fs.writeFileSync(audioStorePath, audioStore, 'utf8');
console.log('Updated src/stores/useAudioStore.ts');
