import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { CrashBoundary } from './app/CrashBoundary';
import { startTheme } from './ui/theme';
import './ui/theme.css';

startTheme();

const root = document.getElementById('root');
if (!root) throw new Error('Element #root fehlt in index.html');

createRoot(root).render(
  <StrictMode>
    <CrashBoundary what="INTERIOR STUDIO">
      <App />
    </CrashBoundary>
  </StrictMode>,
);
