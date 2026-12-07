import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import { useSettingsStore } from '../src/stores/useSettingsStore';
import { useAudioStore } from '../src/stores/useAudioStore';
import { useUIStore } from '../src/stores/useUIStore';

// In-memory mock for localStorage
const mockStorageMap = new Map<string, string>();
const mockStorage = {
  getItem: (key: string) => mockStorageMap.get(key) ?? null,
  setItem: (key: string, val: string) => { mockStorageMap.set(key, String(val)); },
  removeItem: (key: string) => { mockStorageMap.delete(key); },
  clear: () => { mockStorageMap.clear(); },
  key: (index: number) => Array.from(mockStorageMap.keys())[index] ?? null,
  get length() { return mockStorageMap.size; },
};
if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = mockStorage;
}
if (typeof globalThis.window === 'undefined') {
  (globalThis as any).window = globalThis;
}

describe('Dynamic Island & Live Mobile Capsule Architecture', () => {
  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.getState().resetAllSettings();
  });

  describe('1. Settings Store Defaults & Persistence', () => {
    it('initializes dynamic island enabled by default on mobile', () => {
      const state = useSettingsStore.getState();
      expect(state.appearance.dynamicIslandEnabled).toBe(true);
      expect(state.appearance.dynamicIslandPosition).toBe('center');
      expect(state.appearance.dynamicIslandAutoExpand).toBe(true);
    });

    it('updates and persists dynamic island configuration', () => {
      useSettingsStore.getState().updateAppearance({
        dynamicIslandPosition: 'left',
        dynamicIslandAutoExpand: false,
      });

      const updated = useSettingsStore.getState().appearance;
      expect(updated.dynamicIslandPosition).toBe('left');
      expect(updated.dynamicIslandAutoExpand).toBe(false);

      // Verify localStorage persistence
      const saved = JSON.parse(localStorage.getItem('aura_settings_preferences_v2') || '{}');
      expect(saved.appearance.dynamicIslandPosition).toBe('left');
      expect(saved.appearance.dynamicIslandAutoExpand).toBe(false);
    });

    it('supports disabling dynamic island if requested by user', () => {
      useSettingsStore.getState().updateAppearance({
        dynamicIslandEnabled: false,
      });
      expect(useSettingsStore.getState().appearance.dynamicIslandEnabled).toBe(false);
    });
  });

  describe('2. Component Hook Stability & React Invariant Audit', () => {
    it('guarantees DynamicIsland.tsx has zero hooks called after early returns', () => {
      const filePath = path.resolve(__dirname, '../src/components/player/DynamicIsland.tsx');
      expect(fs.existsSync(filePath)).toBe(true);

      const content = fs.readFileSync(filePath, 'utf-8');
      const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true);

      const violations: { hook: string; line: number }[] = [];

      function checkFunction(fnNode: ts.Node) {
        if (!ts.isFunctionDeclaration(fnNode) && !ts.isFunctionExpression(fnNode) && !ts.isArrowFunction(fnNode)) return;
        if (!fnNode.body || !ts.isBlock(fnNode.body)) return;

        let foundReturn = false;

        for (const stmt of fnNode.body.statements) {
          function hasReturn(n: ts.Node): boolean {
            if (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n)) return false;
            if (ts.isReturnStatement(n)) return true;
            let ret = false;
            ts.forEachChild(n, (c) => {
              if (hasReturn(c)) ret = true;
            });
            return ret;
          }

          function findHooks(n: ts.Node) {
            if (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n)) return;
            if (ts.isCallExpression(n)) {
              const text = n.expression.getText(sourceFile);
              if ((/^use[A-Z]/.test(text) || /^React\.use[A-Z]/.test(text)) && !text.includes('.')) {
                if (foundReturn) {
                  const { line } = sourceFile.getLineAndCharacterOfPosition(n.getStart());
                  violations.push({ hook: text, line: line + 1 });
                }
              }
            }
            ts.forEachChild(n, findHooks);
          }

          findHooks(stmt);
          if (hasReturn(stmt)) {
            foundReturn = true;
          }
        }
      }

      ts.forEachChild(sourceFile, function walk(node) {
        checkFunction(node);
        ts.forEachChild(node, walk);
      });

      expect(violations).toEqual([]);
    });
  });
});

