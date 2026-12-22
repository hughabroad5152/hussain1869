import { useEffect, useState } from 'react';
import { Lock, Shield, ShieldCheck, Trash2, X } from 'lucide-react';

const PIN_HASH_KEY = 'kinoframe_safe_mode_pin_hash';
const PIN_SALT_KEY = 'kinoframe_safe_mode_pin_salt';

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomSaltHex(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}:kinoframe-safe-pin`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(digest);
}

export function hasSafeModePin(): boolean {
  try {
    return Boolean(localStorage.getItem(PIN_HASH_KEY) && localStorage.getItem(PIN_SALT_KEY));
  } catch {
    return false;
  }
}

export function clearSafeModePin(): void {
  try {
    localStorage.removeItem(PIN_HASH_KEY);
    localStorage.removeItem(PIN_SALT_KEY);
  } catch {
    // Ignore storage issues
  }
}

async function savePin(pin: string): Promise<void> {
  const salt = randomSaltHex();
  const hash = await hashPin(pin, salt);
  localStorage.setItem(PIN_SALT_KEY, salt);
  localStorage.setItem(PIN_HASH_KEY, hash);
}

async function verifyPin(pin: string): Promise<boolean> {
  try {
    const salt = localStorage.getItem(PIN_SALT_KEY) || '';
    const expected = localStorage.getItem(PIN_HASH_KEY) || '';
    if (!salt || !expected) return false;
    const candidate = await hashPin(pin, salt);
    return candidate === expected;
  } catch {
    return false;
  }
}

export type SafeModePinModalMode = 'unlock' | 'manage';

interface SafeModePinModalProps {
  mode: SafeModePinModalMode;
  safeMode: boolean;
  onUnlockSuccess: () => void;
  onEnableSafeMode: () => void;
  onPinUpdated: () => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function SafeModePinModal({
  mode,
  safeMode,
  onUnlockSuccess,
  onEnableSafeMode,
  onPinUpdated,
  onClose,
  onNotify,
}: SafeModePinModalProps) {
  const [pinExists, setPinExists] = useState<boolean>(() => hasSafeModePin());
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleDigitInput = (val: string, setter: (v: string) => void) => {
    setter(val.replace(/\D/g, '').slice(0, 4));
    setError('');
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentPin.length !== 4) {
      setError('Enter your 4-digit PIN.');
      return;
    }
    setBusy(true);
    try {
      const ok = await verifyPin(currentPin);
      if (!ok) {
        setError('Incorrect PIN. Please try again.');
        return;
      }
      onUnlockSuccess();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNewPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin.length !== 4) {
      setError('PIN must be exactly 4 digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('PIN entries do not match.');
      return;
    }
    setBusy(true);
    try {
      if (pinExists) {
        const ok = await verifyPin(currentPin);
        if (!ok) {
          setError('Current PIN is incorrect.');
          return;
        }
      }
      await savePin(newPin);
      setPinExists(true);
      if (!safeMode) onEnableSafeMode();
      onPinUpdated();
      onNotify(pinExists ? 'Safe Mode PIN updated.' : 'Safe Mode locked with a 4-digit PIN.');
      onClose();
    } catch {
      setError('Could not save PIN on this device. Check browser storage settings and try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = () => {
    clearSafeModePin();
    setPinExists(false);
    setConfirmReset(false);
    onPinUpdated();
    onNotify('Safe Mode PIN cleared on this device.');
    if (mode === 'unlock') {
      onUnlockSuccess();
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="safe-pin-title"
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              {mode === 'unlock' ? <Lock className="w-4.5 h-4.5" /> : <ShieldCheck className="w-4.5 h-4.5" />}
            </span>
            <div>
              <h2
                id="safe-pin-title"
                className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50"
              >
                {mode === 'unlock'
                  ? 'Unlock Safe Mode'
                  : pinExists
                  ? 'Manage Safe Mode PIN'
                  : 'Set Safe Mode PIN'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Stored locally on this device
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN dialog"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {confirmReset ? (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
              Resetting removes the Safe Mode PIN stored on this device. Anyone using this browser will be able to turn Safe Mode off until a new PIN is set.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="flex-1 h-10 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-sm font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="flex-1 h-10 rounded-lg bg-[#e11d48] text-white text-sm font-medium hover:bg-[#be123c] cursor-pointer"
              >
                Confirm reset
              </button>
            </div>
          </div>
        ) : mode === 'unlock' ? (
          <form onSubmit={(e) => void handleUnlock(e)} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                Enter 4-digit PIN to turn Safe Mode off
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                maxLength={4}
                value={currentPin}
                onChange={(e) => handleDigitInput(e.target.value, setCurrentPin)}
                placeholder="••••"
                className="w-full h-11 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-center text-xl tracking-[0.6em] font-mono-num text-zinc-950 dark:text-zinc-50 focus:outline-none focus:border-[#e11d48]"
              />
            </div>

            {error && <p className="text-xs font-medium text-[#e11d48]">{error}</p>}

            <button
              type="submit"
              disabled={busy || currentPin.length !== 4}
              className="w-full h-10 rounded-lg bg-[#e11d48] text-white text-sm font-medium hover:bg-[#be123c] disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Checking...' : 'Unlock & turn off Safe Mode'}
            </button>

            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full text-xs text-zinc-500 hover:text-[#e11d48] cursor-pointer"
            >
              Forgot PIN? Reset local lock
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleSaveNewPin(e)} className="mt-5 space-y-3.5">
            {pinExists && (
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Current 4-digit PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={currentPin}
                  onChange={(e) => handleDigitInput(e.target.value, setCurrentPin)}
                  placeholder="••••"
                  className="w-full h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-center text-base tracking-[0.5em] font-mono-num focus:outline-none focus:border-[#e11d48]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                New 4-digit PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => handleDigitInput(e.target.value, setNewPin)}
                placeholder="••••"
                className="w-full h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-center text-base tracking-[0.5em] font-mono-num focus:outline-none focus:border-[#e11d48]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Confirm 4-digit PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={confirmPin}
                onChange={(e) => handleDigitInput(e.target.value, setConfirmPin)}
                placeholder="••••"
                className="w-full h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-center text-base tracking-[0.5em] font-mono-num focus:outline-none focus:border-[#e11d48]"
              />
            </div>

            {error && <p className="text-xs font-medium text-[#e11d48]">{error}</p>}

            <div className="pt-1 flex flex-col gap-2">
              <button
                type="submit"
                disabled={busy}
                className="w-full h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Shield className="w-4 h-4" />
                {pinExists ? 'Update PIN' : 'Enable Safe Mode & Lock PIN'}
              </button>

              {pinExists && (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="w-full h-9 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-[#e11d48] hover:bg-[#e11d48]/10 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Reset PIN lock
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
