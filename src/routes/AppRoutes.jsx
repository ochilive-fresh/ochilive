import { Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import AuthScreen from '../components/AuthScreen';
import HomePage from '../pages/HomePage';
import ProtectedRoute from './ProtectedRoute';
import AdminRoute from './AdminRoute';

// First-screen routes stay eager; everything else loads on demand so the
// initial bundle stays small on slow connections.
const GoogleAuthCallbackPage = lazyWithRetry(() => import('../pages/GoogleAuthCallbackPage'));
const ForgotPasswordPage = lazyWithRetry(() => import('../pages/ForgotPasswordPage'));
const ResetPasswordPage = lazyWithRetry(() => import('../pages/ResetPasswordPage'));
const DiscoverPage = lazyWithRetry(() => import('../pages/DiscoverPage'));
const MoreUpcomingShowsPage = lazyWithRetry(() => import('../pages/MoreUpcomingShowsPage'));
const MorePopularClipsPage = lazyWithRetry(() => import('../pages/MorePopularClipsPage'));
const ActivityPage = lazyWithRetry(() => import('../pages/ActivityPage'));
const WalletShell = lazyWithRetry(() => import('../pages/wallet/WalletShell'));
const WalletOverview = lazyWithRetry(() => import('../pages/wallet/WalletOverview'));
const WalletRevenue = lazyWithRetry(() => import('../pages/wallet/WalletRevenue'));
const WalletTransactions = lazyWithRetry(() => import('../pages/wallet/WalletTransactions'));
const WalletWithdrawals = lazyWithRetry(() => import('../pages/wallet/WalletWithdrawals'));
const ProfilePage = lazyWithRetry(() => import('../pages/ProfilePage'));
const NotificationsPage = lazyWithRetry(() => import('../pages/NotificationsPage'));
const MessagesPage = lazyWithRetry(() => import('../pages/MessagesPage'));
const SettingsPage = lazyWithRetry(() => import('../pages/SettingsPage'));
const LegalPage = lazyWithRetry(() => import('../pages/LegalPage'));
const AboutPage = lazyWithRetry(() => import('../pages/AboutPage'));
const ContactPage = lazyWithRetry(() => import('../pages/ContactPage'));
const RoomsPage = lazyWithRetry(() => import('../pages/RoomsPage'));
const RoomPage = lazyWithRetry(() => import('../pages/RoomPage'));
const UploadPage = lazyWithRetry(() => import('../pages/UploadPage'));
const LiveViewerPage = lazyWithRetry(() => import('../pages/LiveViewerPage'));
const AdminOverviewPage = lazyWithRetry(() => import('../pages/admin/AdminOverviewPage'));
const AdminUsersPage = lazyWithRetry(() => import('../pages/admin/AdminUsersPage'));
const AdminFollowerPage = lazyWithRetry(() => import('../pages/admin/AdminFollowerPage'));
const AdminPrizeClaimsPage = lazyWithRetry(() => import('../pages/admin/AdminPrizeClaimsPage'));
const AdminContentPage = lazyWithRetry(() => import('../pages/admin/AdminContentPage'));
const AdminRoomsPage = lazyWithRetry(() => import('../pages/admin/AdminRoomsPage'));
const AdminActivityPage = lazyWithRetry(() => import('../pages/admin/AdminActivityPage'));
const AdminAdsPage = lazyWithRetry(() => import('../pages/admin/AdminAdsPage'));
const AdminRoomManagementPage = lazyWithRetry(() => import('../pages/admin/AdminRoomManagementPage'));

const RouteFallback = () => (
  <div className="flex min-h-[40dvh] items-center justify-center">
    <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/15 border-t-[var(--ochi-accent)]" aria-label="Loading" />
  </div>
);

function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/signup" element={<AuthScreen />} />
      <Route path="/login" element={<AuthScreen />} />
      <Route path="/auth/google/callback" element={<GoogleAuthCallbackPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/terms" element={<LegalPage tab="terms" />} />
      <Route path="/privacy" element={<LegalPage tab="privacy" />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/home" element={<HomePage />} />
      <Route path="/video/:videoId" element={<HomePage />} />
      <Route path="/discover" element={<DiscoverPage />} />
      <Route path="/rooms" element={<RoomsPage />} />
      <Route path="/rooms/:roomKey" element={<ProtectedRoute><RoomPage /></ProtectedRoute>} />
      <Route path="/discover/more-upcoming-shows" element={<MoreUpcomingShowsPage />} />
      <Route path="/discover/more-popular-clips" element={<MorePopularClipsPage />} />
      <Route path="/activity" element={<ActivityPage />} />
      <Route path="/messages" element={<ProtectedRoute><MessagesPage /></ProtectedRoute>} />
      <Route path="/messages/:conversationId" element={<ProtectedRoute><MessagesPage /></ProtectedRoute>} />
      <Route path="/wallet" element={<ProtectedRoute><WalletShell /></ProtectedRoute>} />
      <Route path="/wallet/overview" element={<ProtectedRoute><WalletOverview /></ProtectedRoute>} />
      <Route path="/wallet/revenue" element={<ProtectedRoute><WalletRevenue /></ProtectedRoute>} />
      <Route path="/wallet/transactions" element={<ProtectedRoute><WalletTransactions /></ProtectedRoute>} />
      <Route path="/wallet/withdrawals" element={<ProtectedRoute><WalletWithdrawals /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
      <Route path="/profile/:username" element={<ProfilePage />} />
      <Route path="/upload" element={<UploadPage />} />
      <Route path="/live/:roomId" element={<ProtectedRoute><LiveViewerPage /></ProtectedRoute>} />
      <Route path="/notifications" element={<NotificationsPage />} />
      <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
      <Route path="/admin" element={<AdminRoute><AdminOverviewPage /></AdminRoute>} />
      <Route path="/admin/users" element={<AdminRoute><AdminUsersPage /></AdminRoute>} />
      <Route path="/admin/followers" element={<AdminRoute><AdminFollowerPage /></AdminRoute>} />
      <Route path="/admin/prize-claims" element={<AdminRoute><AdminPrizeClaimsPage /></AdminRoute>} />
      <Route path="/admin/content" element={<AdminRoute><AdminContentPage /></AdminRoute>} />
      <Route path="/admin/rooms" element={<AdminRoute><AdminRoomsPage /></AdminRoute>} />
      <Route path="/admin/room-management" element={<AdminRoute><AdminRoomManagementPage /></AdminRoute>} />
      <Route path="/admin/ads" element={<AdminRoute><AdminAdsPage /></AdminRoute>} />
      <Route path="/admin/activity" element={<AdminRoute><AdminActivityPage /></AdminRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}

export default AppRoutes;
