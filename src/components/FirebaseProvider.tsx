import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { upsertUserProfile } from '../services/videoService';

// Keep OAuth access token in memory ONLY — never persist to localStorage/sessionStorage.
let cachedWorkspaceToken: string | null = null;
let isSigningInFlag = false;

export function getCachedWorkspaceToken(): string | null {
  return cachedWorkspaceToken;
}

export function clearCachedWorkspaceToken(): void {
  cachedWorkspaceToken = null;
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  workspaceToken: string | null;
  signIn: () => Promise<User | null>;
  connectWorkspace: () => Promise<string | null>;
  clearWorkspaceToken: () => void;
  logOut: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        if (!cachedWorkspaceToken && !isSigningInFlag) {
          setWorkspaceToken(null);
        }
        void upsertUserProfile({
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName,
          email: firebaseUser.email,
          photoURL: firebaseUser.photoURL,
        }).catch(() => {
          // Profile sync failure is logged in service layer
        });
      } else {
        cachedWorkspaceToken = null;
        setWorkspaceToken(null);
      }
    });
    return unsubscribe;
  }, []);

  const signInWithToken = useCallback(async (): Promise<{
    user: User | null;
    token: string | null;
  }> => {
    setSigningIn(true);
    setAuthError(null);
    isSigningInFlag = true;
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential?.accessToken ?? null;
      cachedWorkspaceToken = token;
      setWorkspaceToken(token);
      setUser(result.user);
      return { user: result.user, token };
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Could not complete Google sign-in. Please allow pop-ups and try again.');
      }
      return { user: null, token: null };
    } finally {
      isSigningInFlag = false;
      setSigningIn(false);
    }
  }, []);

  const signIn = useCallback(async (): Promise<User | null> => {
    const { user: signedInUser } = await signInWithToken();
    return signedInUser;
  }, [signInWithToken]);

  const connectWorkspace = useCallback(async (): Promise<string | null> => {
    const { token } = await signInWithToken();
    return token;
  }, [signInWithToken]);

  const clearWorkspaceToken = useCallback(() => {
    cachedWorkspaceToken = null;
    setWorkspaceToken(null);
  }, []);

  const logOut = useCallback(async () => {
    setAuthError(null);
    cachedWorkspaceToken = null;
    setWorkspaceToken(null);
    await signOut(auth);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        workspaceToken,
        signIn,
        connectWorkspace,
        clearWorkspaceToken,
        logOut,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside FirebaseProvider');
  return ctx;
}
