import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import { useUIStore } from '../src/stores/useUIStore';
import { useAudioStore } from '../src/stores/useAudioStore';
import { Track } from '../src/types/audio';

describe('React Error #300 Invariant & Hook Ordering Regression Tests', () => {
  it('guarantees FullscreenPlayer.tsx contains zero hooks after any early return statements', () => {
    const filePath = path.resolve(__dirname, '../src/components/player/FullscreenPlayer.tsx');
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

    function walk(n: ts.Node) {
      checkFunction(n);
      ts.forEachChild(n, walk);
    }
    walk(sourceFile);

    expect(violations).toEqual([]);
  });

  it('audits all components in src/components for hook-after-return violations', () => {
    const componentsDir = path.resolve(__dirname, '../src/components');
    const violations: { file: string; hook: string; line: number }[] = [];

    function checkFile(filePath: string) {
      const content = fs.readFileSync(filePath, 'utf-8');
      const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true);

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
                  violations.push({ file: path.basename(filePath), hook: text, line: line + 1 });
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

      function walk(n: ts.Node) {
        checkFunction(n);
        ts.forEachChild(n, walk);
      }
      walk(sourceFile);
    }

    function scanDir(dir: string) {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          scanDir(full);
        } else if (entry.isFile() && /\.(tsx|ts)$/.test(entry.name)) {
          checkFile(full);
        }
      }
    }

    scanDir(componentsDir);
    expect(violations).toEqual([]);
  });

  it('verifies UIStore and AudioStore interaction state transitions remain stable', () => {
    const mockTrack: Track = {
      id: 'test_track_1',
      title: 'Neon Nights',
      artist: 'Aura Wave',
      duration: 210,
      audioUrl: 'https://cdn.aura.app/test.mp3',
      artwork: 'https://cdn.aura.app/test.jpg',
    };

    // 1. Initial State: Player Closed, No Track
    useUIStore.getState().setFullscreenPlayerOpen(false);
    useAudioStore.setState({ currentTrack: null });
    expect(useUIStore.getState().isFullscreenPlayerOpen).toBe(false);
    expect(useAudioStore.getState().currentTrack).toBe(null);

    // 2. Interaction: Track Loaded, Player remains closed (Miniplayer active)
    useAudioStore.setState({ currentTrack: mockTrack });
    expect(useAudioStore.getState().currentTrack?.id).toBe('test_track_1');
    expect(useUIStore.getState().isFullscreenPlayerOpen).toBe(false);

    // 3. Interaction: User taps Miniplayer, Opening Fullscreen Player
    useUIStore.getState().setFullscreenPlayerOpen(true);
    expect(useUIStore.getState().isFullscreenPlayerOpen).toBe(true);

    // 4. Interaction: User minimizes or closes Fullscreen Player
    useUIStore.getState().setFullscreenPlayerOpen(false);
    expect(useUIStore.getState().isFullscreenPlayerOpen).toBe(false);

    // 5. Interaction: User switches tracks while player is open and closed
    const mockTrack2: Track = {
      id: 'test_track_2',
      title: 'Cosmic Drift',
      artist: 'Aura Wave',
      duration: 240,
      audioUrl: 'https://cdn.aura.app/test2.mp3',
      artwork: 'https://cdn.aura.app/test2.jpg',
    };
    useAudioStore.setState({ currentTrack: mockTrack2 });
    useUIStore.getState().setFullscreenPlayerOpen(true);
    useUIStore.getState().setFullscreenPlayerOpen(false);

    expect(useAudioStore.getState().currentTrack?.id).toBe('test_track_2');
    expect(useUIStore.getState().isFullscreenPlayerOpen).toBe(false);
  });
});
