import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { installPreloadErrorRecovery } from './lib/preloadRecovery.js';
import './index.css';

installPreloadErrorRecovery();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {/* Outermost boundary: nothing below it may blank the page. A module-level
        boundary inside the shell keeps the navigation usable when only one view
        fails, this one covers everything else (including the shell itself). */}
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
