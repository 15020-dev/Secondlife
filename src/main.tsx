import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import App from './App.tsx';
import { AuthProvider } from './contexts/AuthContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Register Tier 1 Google Maps Platform failure & quota listeners before React mounts
const markMapsFailed = () => {
  (window as unknown as { __gmpMapFailed?: boolean }).__gmpMapFailed = true;
  window.dispatchEvent(new CustomEvent('gmp-map-failed'));
};

(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  markMapsFailed();
};
const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    markMapsFailed();
  } else if (
    msg.includes('InvalidKeyMapError') ||
    msg.includes('ApiNotActivatedMapError') ||
    msg.includes('ApiProjectMapError') ||
    msg.includes('RefererNotAllowedMapError') ||
    msg.includes('BillingNotEnabledMapError') ||
    msg.includes('MissingKeyMapError') ||
    msg.includes('Google Maps JavaScript API error')
  ) {
    markMapsFailed();
  }
};
window.addEventListener(
  'error',
  (ev) => {
    const target = ev.target as { tagName?: string; src?: string } | null;
    if (target?.tagName === 'SCRIPT' && typeof target.src === 'string' && target.src.includes('maps.googleapis.com')) {
      markMapsFailed();
    }
  },
  true,
);

const rootElement = document.getElementById('root');

function renderPreMountFallback() {
  if (!rootElement || rootElement.childElementCount > 0) return;
  window.setTimeout(() => {
    if (!rootElement || rootElement.childElementCount > 0) return;
    rootElement.innerHTML =
      '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#F8FAF8;color:#172B25;font-family:system-ui,sans-serif;"><div style="max-width:420px;width:100%;background:#FFFFFF;border:1px solid rgba(6,78,59,0.14);border-radius:24px;padding:28px;text-align:center;box-shadow:0 16px 40px rgba(2,44,34,0.08);"><h1 style="margin:0 0 8px;font-size:18px;font-weight:700;">Aplikasi Second Life Perlu Dimuat Ulang</h1><p style="margin:0 0 18px;font-size:13px;line-height:1.6;color:#3F5951;">Terjadi gangguan saat memuat halaman. Klik tombol di bawah untuk menyegarkan tampilan.</p><button type="button" onclick="window.location.reload()" style="border:0;border-radius:9999px;background:#064E3B;color:#FFFFFF;padding:10px 20px;font-size:13px;font-weight:600;cursor:pointer;">Muat Ulang Halaman</button></div></div>';
  }, 150);
}

window.addEventListener('error', () => {
  renderPreMountFallback();
});

window.addEventListener('unhandledrejection', (ev) => {
  const msg = String(ev.reason || '');
  if (
    rootElement &&
    rootElement.childElementCount === 0 &&
    /module|chunk|import|syntax|reference|typeerror/i.test(msg)
  ) {
    renderPreMountFallback();
  }
});

if (rootElement) {
  createRoot(rootElement).render(
    <ErrorBoundary fallbackTitle="Aplikasi Second Life Perlu Dimuat Ulang">
      <MotionConfig reducedMotion="user">
        <AuthProvider>
          <App />
        </AuthProvider>
      </MotionConfig>
    </ErrorBoundary>,
  );
}
