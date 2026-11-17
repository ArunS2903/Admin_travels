import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { ADMIN_ROLE } from '../lib/constants';
import { FullPageSpinner } from '../components/ui/Spinner';

/**
 * Wraps every page that needs a session. While the provider is still resolving
 * whether this tab is signed in, it renders a splash rather than redirecting -
 * otherwise a reload would bounce a signed-in admin to the login page for a
 * frame before bouncing them back.
 *
 * The attempted path is passed along in router state so the login page can
 * return the operator to where they were going.
 */
export function ProtectedRoute() {
  const { isAuthenticated, initialising } = useAuth();
  const location = useLocation();

  if (initialising) return <FullPageSpinner label="Checking your session" />;

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return <Outlet />;
}

/**
 * The inverse: keeps a signed-in admin off the login and sign-up pages, so the
 * back button after signing in does not land on a form they no longer need.
 */
export function PublicOnlyRoute() {
  const { isAuthenticated, initialising } = useAuth();

  if (initialising) return <FullPageSpinner label="Checking your session" />;
  if (isAuthenticated) return <Navigate to="/" replace />;

  return <Outlet />;
}

/**
 * Restricts a branch of the router to super_admins.
 *
 * This is convenience, not security: the backend's requireRole middleware is
 * what actually protects the data. Hiding the page only spares an ordinary
 * admin a wall of 403s.
 */
export function SuperAdminRoute() {
  const { admin, initialising } = useAuth();

  if (initialising) return <FullPageSpinner label="Checking your session" />;

  if (admin?.role !== ADMIN_ROLE.SUPER_ADMIN) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
