import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, CheckCircle2, Cloud, LogOut, Mail, X } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface AuthModalProps {
  open: boolean;
  user: User | null;
  onClose: () => void;
  onSignedOut: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  user,
  onClose,
  onSignedOut,
}) => {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    if (!supabase) return;
    setError(null);
    setSending(true);
    try {
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (oauthErr) throw oauthErr;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
      setSending(false);
    }
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!supabase || !trimmed) return;
    setError(null);
    setSending(true);
    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: trimmed,
        options: {
          emailRedirectTo: window.location.origin,
        },
      });
      if (otpErr) throw otpErr;
      setMagicLinkSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send magic link.');
    } finally {
      setSending(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    setSending(true);
    try {
      const { error: signOutErr } = await supabase.auth.signOut();
      if (signOutErr) {
        await supabase.auth.signOut({ scope: 'local' });
      }
      onSignedOut();
      onClose();
    } catch {
      await supabase.auth.signOut({ scope: 'local' });
      onSignedOut();
      onClose();
    } finally {
      setSending(false);
    }
  };

  const resetAndClose = () => {
    setError(null);
    setMagicLinkSent(false);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={resetAndClose}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 145,
            background: 'rgba(20, 14, 9, 0.56)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 'max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))',
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 410,
              borderRadius: 20,
              background: '#f7f1e7',
              color: '#2c2016',
              border: '1px solid rgba(112, 76, 44, 0.22)',
              boxShadow: '0 30px 80px rgba(0, 0, 0, 0.36)',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '18px 22px 14px',
                borderBottom: '1px solid rgba(112, 76, 44, 0.12)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    background: 'rgba(133, 86, 50, 0.14)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#6b4220',
                  }}
                >
                  <Cloud size={16} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>
                    {user ? 'Your Shelf Account' : 'Sign in to Folio'}
                  </h2>
                  <p style={{ margin: 0, fontSize: 11.5, color: '#755c44' }}>
                    {user ? 'Cloud sync active' : 'Sync books across Mac, iPhone & iPad'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
                aria-label="Close account modal"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 999,
                  border: 'none',
                  background: 'rgba(112, 76, 44, 0.08)',
                  color: '#4c3624',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ padding: '20px 22px 24px' }}>
              {!isSupabaseConfigured ? (
                <div style={{ fontSize: 13, lineHeight: 1.55, color: '#5b4430' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontWeight: 600,
                      marginBottom: 8,
                      color: '#3c2919',
                    }}
                  >
                    <BookOpen size={16} />
                    Demo Reading Room Active
                  </div>
                  <p style={{ margin: '0 0 12px' }}>
                    Cloud sync is ready once <code>VITE_SUPABASE_URL</code> and{' '}
                    <code>VITE_SUPABASE_ANON_KEY</code> are configured.
                  </p>
                  <p style={{ margin: 0, fontSize: 12, color: '#78604a' }}>
                    Until then, you can still explore the sample volumes and save PDFs locally on this device.
                  </p>
                </div>
              ) : user ? (
                <div>
                  <div
                    style={{
                      padding: '14px 16px',
                      borderRadius: 12,
                      background: 'rgba(133, 86, 50, 0.08)',
                      border: '1px solid rgba(112, 76, 44, 0.14)',
                      marginBottom: 18,
                    }}
                  >
                    <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#7a5d42', fontWeight: 600 }}>
                      Signed in as
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 500, marginTop: 4, wordBreak: 'break-all' }}>
                      {user.email || user.user_metadata?.full_name || 'Reader'}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#78604a', marginTop: 6 }}>
                      Your PDFs, covers, and page progress sync privately across your devices.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="pill-btn"
                    onClick={() => void handleSignOut()}
                    disabled={sending}
                    style={{ width: '100%', justifyContent: 'center', height: 40 }}
                  >
                    <LogOut size={14} />
                    <span>Sign out</span>
                  </button>
                </div>
              ) : magicLinkSent ? (
                <div style={{ textAlign: 'center', padding: '12px 4px 6px' }}>
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 999,
                      background: 'rgba(72, 122, 82, 0.14)',
                      color: '#2e6a3d',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 14px',
                    }}
                  >
                    <CheckCircle2 size={24} />
                  </div>
                  <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--font-serif)', fontSize: 22, fontWeight: 500 }}>
                    Check your inbox
                  </h3>
                  <p style={{ margin: '0 0 18px', fontSize: 13, color: '#6b513b', lineHeight: 1.5 }}>
                    We sent a magic sign-in link to <strong>{email}</strong>. Open it on this device to unlock your private shelf.
                  </p>
                  <button
                    type="button"
                    className="pill-btn"
                    onClick={resetAndClose}
                    style={{ margin: '0 auto' }}
                  >
                    Done
                  </button>
                </div>
              ) : (
                <div>
                  <p style={{ margin: '0 0 16px', fontSize: 13, color: '#644c37', lineHeight: 1.5 }}>
                    Sign in to upload personal PDFs and pick up on the exact page across Mac, iPhone, and iPad.
                  </p>

                  <button
                    type="button"
                    onClick={() => void handleGoogleSignIn()}
                    disabled={sending}
                    style={{
                      width: '100%',
                      height: 42,
                      borderRadius: 11,
                      border: '1px solid rgba(92, 62, 36, 0.24)',
                      background: '#fffdf9',
                      color: '#2c2016',
                      fontSize: 13.5,
                      fontWeight: 500,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 9,
                      cursor: 'pointer',
                      boxShadow: '0 1px 3px rgba(60, 38, 18, 0.08)',
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </button>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      margin: '16px 0',
                      color: '#8a7059',
                      fontSize: 11.5,
                    }}
                  >
                    <div style={{ flex: 1, height: 1, background: 'rgba(112, 76, 44, 0.16)' }} />
                    <span>or email link</span>
                    <div style={{ flex: 1, height: 1, background: 'rgba(112, 76, 44, 0.16)' }} />
                  </div>

                  <form onSubmit={(e) => void handleMagicLink(e)}>
                    <div style={{ position: 'relative', marginBottom: 10 }}>
                      <Mail
                        size={15}
                        style={{
                          position: 'absolute',
                          left: 12,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          color: '#8a7059',
                        }}
                      />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        autoComplete="email"
                        style={{
                          width: '100%',
                          height: 40,
                          padding: '0 12px 0 38px',
                          borderRadius: 10,
                          border: '1px solid rgba(112, 76, 44, 0.25)',
                          background: '#fffcf7',
                          fontSize: 14,
                          color: '#2c2016',
                          outline: 'none',
                        }}
                      />
                    </div>
                    <button
                      type="submit"
                      className="pill-btn primary"
                      disabled={sending || !email.trim()}
                      style={{ width: '100%', justifyContent: 'center', height: 40 }}
                    >
                      <span>{sending ? 'Sending…' : 'Send Magic Link'}</span>
                    </button>
                  </form>

                  {error && (
                    <div
                      style={{
                        marginTop: 12,
                        padding: '9px 12px',
                        borderRadius: 9,
                        background: 'rgba(182, 58, 42, 0.1)',
                        border: '1px solid rgba(182, 58, 42, 0.24)',
                        color: '#8d2b1f',
                        fontSize: 12,
                        lineHeight: 1.4,
                      }}
                    >
                      {error}
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
