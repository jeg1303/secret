import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// Suppress unhandled promise rejections from browser extensions (e.g. Blackbox AI telemetry)
// These originate from extension scripts, not from application code.
window.addEventListener('unhandledrejection', (e) => {
  const msg = e.reason?.message ?? String(e.reason ?? '');
  if (
    msg.includes('useblackbox.io') ||
    msg.includes('Failed to fetch') && e.reason?.stack?.includes('extension')
  ) {
    e.preventDefault();
  }
});
