import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import App from './App.tsx'
import { SettingsProvider, initialLanguage } from './context/SettingsContext'
import { loadLanguage } from './i18n'
import { AuthProvider } from './context/AuthContext'
import { GoogleOAuthProvider } from '@react-oauth/google'
import { queryClient } from './lib/queryClient'
import { prepareFastStart } from './lib/fastStart'
import { preloadPage } from './pages/lazyPages'
import { captureLaunchIntent } from './utils/shareIntent'
import { installErrorReporting, reportClientError } from './lib/errorReporting'

installErrorReporting()

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || 'placeholder-client-id'

// Fetch the user's language chunk first so the first paint is already translated.
// A shortcut or share-sheet launch is remembered (and its URL cleaned) meanwhile.
// The last account's stored data comes along, so the app opens with it (lib/fastStart).
void Promise.all([
  loadLanguage(initialLanguage()),
  captureLaunchIntent().catch(() => {}),
  prepareFastStart(queryClient, () => preloadPage(window.location.hash.slice(1).split('?')[0])),
]).then(() => createRoot(document.getElementById('root')!, {
  onUncaughtError: (error) => { console.error(error); reportClientError('render', error) },
  onCaughtError: (error) => { console.error(error); reportClientError('render', error) },
}).render(
  <StrictMode>
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <SettingsProvider>
            <App />
          </SettingsProvider>
        </AuthProvider>
      </QueryClientProvider>
    </GoogleOAuthProvider>
  </StrictMode>,
))
