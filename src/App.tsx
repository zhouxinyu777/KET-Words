import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { BankPage } from './pages/BankPage';
import { GroupPage } from './pages/GroupPage';
import { QuizPage } from './pages/QuizPage';
import { ProgressPage } from './pages/ProgressPage';

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
  }, [pathname]);

  return null;
}

export function AppRoutes() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/units" element={<BankPage bank="units" />} />
          <Route path="/topics" element={<BankPage bank="topics" />} />
          <Route path="/roots" element={<BankPage bank="roots" />} />
          <Route path="/units/:groupId" element={<GroupPage bank="units" />} />
          <Route path="/topics/:groupId" element={<GroupPage bank="topics" />} />
          <Route path="/roots/:groupId" element={<GroupPage bank="roots" />} />
          <Route path="/test/:bank/:scopeId/:mode" element={<QuizPage />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </>
  );
}

export default function App() {
  return <AppRoutes />;
}
