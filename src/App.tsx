import { useState, useEffect, useRef } from 'react';
import { AuthProvider, useAuth } from './lib/auth';
import { CallProvider } from './lib/calls';
import { ThemeProvider, useTheme, getLogoUrl } from './lib/theme';
import { AppLanguageProvider, useAppLang } from './lib/i18n';
import { NotificationProvider } from './lib/notifications';
import UiTranslator from './components/UiTranslator';
import AuthPage from './components/AuthPage';
import ChatApp from './ChatApp';
import CallModal from './components/CallModal';
import InstallPrompt from './components/InstallPrompt';
import BubbleLoader from './components/BubbleLoader';
import PinScreen from './components/PinScreen';
import OAuthAuthorizePage from './components/OAuthAuthorizePage';
import TerminalLoginPage from './components/TerminalLoginPage';
import MaintenanceScreen from './components/MaintenanceScreen';
import ProfileLoadError from './components/ProfileLoadError';
import ActiveTabGuard from './components/ActiveTabGuard';
import { useMaintenanceStatus } from './lib/maintenance';
import { ROUTES, UNLOCK_RETURN_KEY, currentPath } from './lib/routes';
import { comboFromEvent, comboMatches, getStoredHotkey } from './lib/hotkeys';
import BubblePopupHost from './components/BubblePopups';

function isRunningAsPWA(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true
  );
}

function isMobileBrowser(): boolean {
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
}

function isChromeOnIOS(): boolean {
  return /CriOS/.test(navigator.userAgent) && /iPhone|iPad|iPod/.test(navigator.userAgent);
}

function initialAuthScreen(path: string): 'signin' | 'signup' | 'forgot' {
  if (path === ROUTES.signup) return 'signup';
  if (path === ROUTES.forgotPassword) return 'forgot';
  return 'signin';
}

function AppInner() {
  const { user, loading, profile, pinLocked, unlockWithPin, unlockWithPassword, confirmUnlock, lockApp, signOut, profileLoadFailed, retryProfileLoad } = useAuth();
  const { t } = useAppLang();
  const maintenance = useMaintenanceStatus();
  const [adminSignIn, setAdminSignIn] = useState(false);
  const [installDismissed, setInstallDismissed] = useState(false);
  const [, refreshRoute] = useState(0);
  const path = currentPath();

  useEffect(() => {
    const handlePopState = () => refreshRoute(value => value + 1);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Configurable emergency shortcuts set in Security settings: one locks the
  // app to the PIN screen, one logs out immediately. The two can't be the same.
  const hotkeyUserId = user?.id ?? null;
  const hotkeyProfileRef = useRef(profile);
  useEffect(() => { hotkeyProfileRef.current = profile; }, [profile]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!hotkeyUserId) return;
      const combo = comboFromEvent(e);
      if (!combo) return;
      if (comboMatches(e, getStoredHotkey(hotkeyUserId, 'lock'))) {
        const p = hotkeyProfileRef.current;
        if (p && ((p.pin_hash && p.pin_voluntary) || p.fingerprint_enabled)) {
          e.preventDefault();
          lockApp();
        }
      } else if (comboMatches(e, getStoredHotkey(hotkeyUserId, 'logout'))) {
        e.preventDefault();
        void signOut();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hotkeyUserId, lockApp, signOut]);

  useEffect(() => {
    if (user && (path === ROUTES.login || path === ROUTES.signup || path === ROUTES.forgotPassword)) {
      window.history.replaceState(null, '', ROUTES.home);
    }
  }, [user, path]);

  const hasLock = !!(profile?.pin_hash && profile?.pin_voluntary) || !!(profile?.fingerprint_enabled && (profile?.unlock_preference === 'fingerprint' || profile?.unlock_preference === 'both'));
  const pinLockActive = Boolean(user && pinLocked && hasLock);

  useEffect(() => {
    if (pinLockActive) {
      if (currentPath() === ROUTES.unlock) return;
      sessionStorage.setItem(UNLOCK_RETURN_KEY, window.location.pathname + window.location.search);
      window.history.replaceState(null, '', ROUTES.unlock);
    } else if (currentPath() === ROUTES.unlock) {
      const returnPath = sessionStorage.getItem(UNLOCK_RETURN_KEY) ?? ROUTES.home;
      sessionStorage.removeItem(UNLOCK_RETURN_KEY);
      window.history.replaceState(null, '', returnPath);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  }, [pinLockActive]);

  if (!maintenance.loaded) return <LoadingScreen />;
  const isAdminSession = Boolean(user && profile?.is_admin);
  if (maintenance.enabled && !isAdminSession) {
    if (!user && !adminSignIn) {
      return <MaintenanceScreen message={maintenance.message} onAdminSignIn={() => setAdminSignIn(true)} />;
    }
    if (user && !profile) return profileLoadFailed ? <ProfileLoadError onRetry={retryProfileLoad} /> : <LoadingScreen />;
    if (user) return <MaintenanceScreen message={maintenance.message} />;
  }

  // Install prompt only for users who aren't logged in yet
  if (!user && !loading && isMobileBrowser() && !isRunningAsPWA() && !installDismissed) {
    return <InstallPrompt onContinue={() => setInstallDismissed(true)} />;
  }

  if (loading) return <LoadingScreen />;

  if (!user) return <AuthPage initialScreen={initialAuthScreen(path)} />;
  if (!profile) return profileLoadFailed ? <ProfileLoadError onRetry={retryProfileLoad} /> : <LoadingScreen />;

  // While the PIN lock is active, the chat app is NOT mounted at all — the PIN
  // screen is the only thing in the DOM. This prevents text selection,
  // copy-to-clipboard and browser extensions from reading real chat content
  // underneath the lock overlay.
  const chatApp = pinLockActive ? null : (
    <NotificationProvider>
      <CallProvider>
        <ChatApp />
        <CallModal />
      </CallProvider>
    </NotificationProvider>
  );

  // While locked, the PIN screen replaces the app entirely — nothing else renders.
  const pinOverlay = null;
  void pinOverlay;

  if (path === ROUTES.oauthAuthorize) {
    return (
      <ActiveTabGuard userId={user.id}>
        <OAuthAuthorizePage />
        <BubblePopupHost />
      </ActiveTabGuard>
    );
  }

  // Terminal device sign-in: same approval style as the OAuth page. Works for
  // signed-in users; signed-out visitors are sent to the login page first and
  // land back here because the URL keeps the device code.
  if (path.startsWith('/terminal-login/')) {
    const deviceCode = decodeURIComponent(path.split('/')[2] ?? '');
    if (!user) {
      return (
        <AuthPage
          initialScreen="signin"
          notice="Sign in first, then Bubble will bring you back here to approve this computer."
        />
      );
    }
    if (!profile) return <LoadingScreen />;
    return (
      <ActiveTabGuard userId={user.id}>
        <TerminalLoginPage deviceCode={deviceCode} />
        <BubblePopupHost />
      </ActiveTabGuard>
    );
  }

  return (
    <ActiveTabGuard userId={user.id}>
      {profile?.is_suspended && <SuspendedNotice />}
      {pinLockActive ? (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'var(--pin-bg, #0b1220)' }}
          onCopy={(e) => e.preventDefault()}
          onCut={(e) => e.preventDefault()}
          onContextMenu={(e) => e.preventDefault()}
          suppressContentEditableWarning
        >
          <PinScreen
            onUnlock={unlockWithPin}
            onUsePassword={unlockWithPassword}
            onConfirmUnlock={confirmUnlock}
            userName={profile.display_name ?? undefined}
            avatarUrl={profile.avatar_url}
            pinLength={profile.pin_length ?? 4}
          />
        </div>
      ) : (
        <>
          {chatApp}
          <BubblePopupHost />
        </>
      )}
    </ActiveTabGuard>
  );
}

function SuspendedNotice() {
  return (
    <div role="status" className="fixed top-0 inset-x-0 z-[9998] px-4 py-2 bg-amber-500 text-white text-center text-[12px] font-medium shadow-lg transition-opacity duration-300 hover:opacity-40">
      Your account is suspended. You can view your chats and update your account info and security settings, but you cannot send messages.
    </div>
  );
}

function LoadingScreen() {
  const { resolvedTheme } = useTheme();
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center transition-colors duration-300">
      <div className="flex flex-col items-center gap-4">
        <div className="w-16 h-16 rounded-2xl overflow-hidden shadow-2xl ring-2 ring-slate-200 dark:ring-white/10">
          <img src={getLogoUrl(resolvedTheme)} alt="Bubble" className="w-full h-full object-cover" />
        </div>
        <BubbleLoader size={36} />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <AppLanguageProvider>
          <UiTranslator />
          <AppInner />
        </AppLanguageProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}
