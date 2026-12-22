import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AudioUnlock } from './components/AudioUnlock';
import { EffectsHost } from './components/EffectsHost';
import { Layout } from './components/Layout';
import { GuestRoute, ProtectedRoute } from './components/RouteGuards';
import { AuthedApp } from './context/AuthedApp';
import { HomePage } from './pages/HomePage';
import { BankPage } from './pages/BankPage';
import { GroupPage } from './pages/GroupPage';
import { QuizPage } from './pages/QuizPage';
import { ProgressPage } from './pages/ProgressPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { MistakesPage } from './pages/MistakesPage';
import { QuickTestPage } from './pages/QuickTestPage';

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
  }, [pathname]);

  return null;
}

/**
 * Marks the document root while a quiz route is mounted. The phone stylesheet
 * uses this route-level class (instead of relying only on :has) to hide the
 * page scrollbar while keeping the page scrollable on short devices.
 */
function QuizRouteClass() {
  const { pathname } = useLocation();
  const isQuiz = pathname.startsWith('/test/');

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('quiz-route', isQuiz);
    return () => {
      root.classList.remove('quiz-route');
    };
  }, [isQuiz]);

  return null;
}

export function AppRoutes() {
  return (
    <>
      <AudioUnlock />
      <EffectsHost />
      <ScrollToTop />
      <QuizRouteClass />
      <Routes>
        <Route
          path="/login"
          element={
            <GuestRoute>
              <LoginPage />
            </GuestRoute>
          }
        />
        <Route
          path="/register"
          element={
            <GuestRoute>
              <RegisterPage />
            </GuestRoute>
          }
        />

        {/* Auth-first: every app route below requires a signed-in account. */}
        <Route element={<ProtectedRoute />}>
          <Route element={<AuthedApp />}>
            <Route element={<Layout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/units" element={<BankPage bank="units" />} />
              <Route path="/topics" element={<BankPage bank="topics" />} />
              <Route path="/roots" element={<BankPage bank="roots" />} />
              <Route path="/units/:groupId" element={<GroupPage bank="units" />} />
              <Route path="/topics/:groupId" element={<GroupPage bank="topics" />} />
              <Route path="/roots/:groupId" element={<GroupPage bank="roots" />} />
              <Route path="/quick-test/units" element={<QuickTestPage bank="units" />} />
              <Route path="/quick-test/topics" element={<QuickTestPage bank="topics" />} />
              <Route path="/quick-test/roots" element={<QuickTestPage bank="roots" />} />
              <Route path="/mistakes" element={<MistakesPage />} />
              <Route path="/progress" element={<ProgressPage />} />
            </Route>
            {/* The test screen owns its top bar so it can show the round controls.
                bank="mistakes" with scopeId="all" is the mistakes re-test route. */}
            <Route path="/test/:bank/:scopeId/:mode" element={<QuizPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </>
  );
}

export default function App() {
  return <AppRoutes />;
}
