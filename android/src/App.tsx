import React from 'react';
import { Shell } from './components/layout/Shell';
import { ErrorBoundary } from './components/common/ErrorBoundary';

export const App: React.FC = () => {
  return (
    <ErrorBoundary fallbackTitle="AURA Playback Protection">
      <Shell />
    </ErrorBoundary>
  );
};

export default App;
