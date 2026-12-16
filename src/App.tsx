import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  authFetch,
  logOut,
  signInWithGoogle,
} from './lib/firebase.ts';
import type { AuthSessionContext } from '../packages/shared-types/index.ts';
import {
  PublicCatalogView,
  type PublicCatalogData,
} from './apps/PublicCatalogView.tsx';
import { CustomerPortal } from './apps/customer/CustomerPortal.tsx';
import { OwnerPortal } from './apps/owner/OwnerPortal.tsx';
import { AdminPortal } from './apps/admin/AdminPortal.tsx';

type ActivePortal = 'discover' | 'customer' | 'owner' | 'admin';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<AuthSessionContext | null>(null);
  const [catalog, setCatalog] = useState<PublicCatalogData | null>(null);
  const [portal, setPortal] = useState<ActivePortal>('discover');
  const [authError, setAuthError] = useState<string | null>(null);
  const [activatingSandbox, setActivatingSandbox] = useState(false);
  const [prefilledQr, setPrefilledQr] = useState<{
    payload: string;
    branchId: string;
  } | null>(null);

  const loadCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/public/catalog');
      if (res.ok) {
        const json = await res.json();
        setCatalog(json);
      }
    } catch (err) {
      console.error('Catalog fetch error:', err);
    }
  }, []);

  const loadSession = useCallback(async () => {
    if (!auth.currentUser) {
      setSession(null);
      return;
    }
    try {
      const res = await authFetch('/api/auth/me');
      if (res.ok) {
        const json = await res.json();
        setSession(json);
      }
    } catch (err) {
      console.error('Session fetch error:', err);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        void loadSession();
      } else {
        setSession(null);
      }
    });
    return () => unsub();
  }, [loadCatalog, loadSession]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.',
      );
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setSession(null);
    setPortal('discover');
  };

  const handleActivateSandbox = async () => {
    setActivatingSandbox(true);
    setAuthError(null);
    try {
      const res = await authFetch('/api/auth/pilot-sandbox', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to activate pilot workspace');
      await loadSession();
      await loadCatalog();
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : 'Failed to activate pilot workspace.',
      );
    } finally {
      setActivatingSandbox(false);
    }
  };

  const needsSandboxPrompt =
    Boolean(session) &&
    session!.memberships.length === 0 &&
    session!.profile.platformRole !== 'super_admin';

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F3EA] text-[#292D2B]">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#FAF8F2]/95 backdrop-blur-md border-b border-[#E2DDD0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setPortal('discover')}
            className="text-xl font-bold tracking-tight text-[#183C32] whitespace-nowrap shrink-0 cursor-pointer"
          >
            MessMate
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: 'discover', label: 'Discover' },
                { id: 'customer', label: 'Customer App' },
                { id: 'owner', label: 'Owner Console' },
                { id: 'admin', label: 'Super Admin' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPortal(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  portal === item.id
                    ? 'border-[#183C32] text-[#183C32] font-semibold'
                    : 'border-transparent text-[#5A605D] hover:text-[#183C32]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {!authReady ? (
              <span className="text-xs text-[#5A605D] whitespace-nowrap">Checking session...</span>
            ) : firebaseUser ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="px-4 py-2 rounded-lg border border-[#183C32] text-[#183C32] text-xs font-semibold hover:bg-[#183C32] hover:text-[#F6F3EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="px-4 py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold hover:bg-[#112C24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In with Google
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        {/* Mobile Portal Switcher */}
        <div className="md:hidden flex items-center gap-1 p-1 mb-5 bg-white border border-[#E2DDD0] rounded-lg overflow-x-auto">
          {(
            [
              { id: 'discover', label: 'Discover' },
              { id: 'customer', label: 'Customer' },
              { id: 'owner', label: 'Owner' },
              { id: 'admin', label: 'Admin' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPortal(item.id)}
              className={`flex-1 px-2.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap ${
                portal === item.id
                  ? 'bg-[#183C32] text-[#F6F3EA]'
                  : 'text-[#5A605D]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {authError ? (
          <div className="mb-6 bg-[#FDF2F2] border border-[#E6B8B8] text-[#8E2424] rounded-xl px-4 py-3 text-sm">
            {authError}
          </div>
        ) : null}

        {needsSandboxPrompt ? (
          <div className="mb-6 bg-white border border-[#E2DDD0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-[#183C32]">
                Ready to evaluate all three MessMate portals?
              </h2>
              <p className="mt-1 text-xs text-[#5A605D]">
                Provision live Customer, Mess Owner, Staff, and Super Admin memberships for your
                account in PostgreSQL, or subscribe to a plan directly below.
              </p>
            </div>
            <button
              type="button"
              disabled={activatingSandbox}
              onClick={handleActivateSandbox}
              className="px-4 py-2 rounded-lg bg-[#E5A65C] text-[#183C32] text-xs font-semibold hover:opacity-90 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activatingSandbox ? 'Provisioning...' : 'Activate Pilot Workspace'}
            </button>
          </div>
        ) : null}

        {portal === 'discover' && (
          <PublicCatalogView
            catalog={catalog}
            isSignedIn={Boolean(firebaseUser)}
            onSignIn={handleSignIn}
            onOpenCustomer={() => setPortal('customer')}
            onOpenOwner={() => setPortal('owner')}
          />
        )}

        {portal !== 'discover' && !firebaseUser && (
          <div className="bg-white border border-[#E2DDD0] rounded-2xl p-10 text-center max-w-lg mx-auto my-8">
            <h2 className="text-xl font-bold text-[#183C32]">
              Sign in required for {portal === 'customer' ? 'Customer App' : portal === 'owner' ? 'Owner Console' : 'Super Admin'}
            </h2>
            <p className="mt-2 text-sm text-[#5A605D]">
              All tenant data, meal credits, QR passes, and administrative operations are protected
              by Firebase ID token verification and PostgreSQL RBAC.
            </p>
            <button
              type="button"
              onClick={handleSignIn}
              className="mt-6 px-5 py-2.5 rounded-lg bg-[#183C32] text-[#F6F3EA] text-sm font-semibold hover:bg-[#112C24] cursor-pointer"
            >
              Sign In with Google
            </button>
          </div>
        )}

        {portal === 'customer' && firebaseUser && session && (
          <CustomerPortal
            session={session}
            catalog={catalog}
            onRefreshSession={() => void loadSession()}
            onSendQrToScanner={(payload, branchId) => {
              setPrefilledQr({ payload, branchId });
              setPortal('owner');
            }}
          />
        )}

        {portal === 'owner' && firebaseUser && session && (
          <OwnerPortal
            session={session}
            prefilledQr={prefilledQr}
            onClearPrefilledQr={() => setPrefilledQr(null)}
            onRefreshSession={() => void loadSession()}
          />
        )}

        {portal === 'admin' && firebaseUser && session && (
          <AdminPortal session={session} />
        )}
      </main>

      <footer className="border-t border-[#E2DDD0] bg-[#FAF8F2] py-5 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#5A605D]">
          <span>MessMate · Smart Meals. Simple Management.</span>
          <span>INR Minor-Unit Ledger · Asia/Kolkata (IST)</span>
        </div>
      </footer>
    </div>
  );
}
