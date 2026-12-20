import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AppErrorBoundary } from './components/AppErrorBoundary';

const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const AuthPage = lazy(() =>
  import('./pages/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const LegalPage = lazy(() =>
  import('./pages/LegalPage').then((m) => ({ default: m.LegalPage }))
);
const PublicProfilePage = lazy(() =>
  import('./pages/PublicProfilePage').then((m) => ({
    default: m.PublicProfilePage,
  }))
);
const OpenRouterCallbackPage = lazy(() =>
  import('./pages/OpenRouterCallbackPage').then((m) => ({
    default: m.OpenRouterCallbackPage,
  }))
);

function RouteLoadingFallback() {
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center gap-3 app-bg-canvas animate-fade-in">
      <div className="w-9 h-9 rounded-full border-2 border-sky-400/30 border-t-sky-400 animate-spin" />
      <p className="text-xs font-semibold app-canvas-subtitle">
        Memuat Philia Tracker...
      </p>
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: '#111c2d',
              color: '#f3f7fc',
              border: '1px solid rgba(148, 179, 214, 0.22)',
              borderRadius: '12px',
              fontWeight: 600,
              boxShadow: '0 12px 28px -6px rgba(4, 9, 17, 0.55)',
            },
          }}
        />
        <AppErrorBoundary>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<AuthPage />} />
              <Route path="/privacy" element={<LegalPage />} />
              <Route path="/terms" element={<LegalPage />} />
              <Route path="/auth/callback" element={<AuthPage />} />
              <Route
                path="/ai-oauth/openrouter"
                element={<OpenRouterCallbackPage />}
              />
              <Route path="/u/:handle" element={<PublicProfilePage />} />
              <Route path="/profile/:handle" element={<PublicProfilePage />} />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <PublicProfilePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/showcase" element={<LandingPage />} />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <SettingsPage />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </AppErrorBoundary>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
