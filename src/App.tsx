import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { User } from '@supabase/supabase-js';
import type { BookMeta, GeminiSettings, ReaderTheme, ShelfRect } from './types';
import {
  clearCloudBookCache,
  deleteBookRecord,
  getAllBookMeta,
  getBookRecord,
  hasSeededSamples,
  markSamplesSeeded,
  saveBookRecord,
  updateBookProgress,
} from './lib/db';
import {
  computeProgress,
  deleteCloudBook,
  fetchUserCloudBooks,
  loadCloudBookPdfData,
  syncCloudBookProgress,
  uploadCloudBook,
} from './lib/cloudLibrary';
import { formatErrorMessage, isSupabaseConfigured, supabase } from './lib/supabase';
import { extractBookInfo, loadPdfDocument, type PDFDocumentProxy } from './lib/pdf';
import { createSampleBooks } from './lib/sampleBooks';
import { bookAudio } from './lib/audio';
import { loadGeminiSettings, saveGeminiSettings } from './lib/gemini';
import { Bookshelf } from './components/Bookshelf';
import { BookOpeningStage, type OpeningPhase } from './components/BookOpeningStage';
import { BookReader } from './components/BookReader';
import { AiSettingsModal } from './components/AiSettingsModal';
import { AuthModal } from './components/AuthModal';

interface ActiveSession {
  book: BookMeta;
  originRect: ShelfRect;
  phase: OpeningPhase | 'reading';
  pdfDoc: PDFDocumentProxy | null;
}

function computePageSize(
  aspectRatio: number,
  vw: number,
  vh: number,
  isPortrait: boolean
): { width: number; height: number } {
  if (isPortrait) {
    const maxWidth = Math.max(260, vw - 32);
    const maxHeight = Math.max(360, vh - 164);
    let pageHeight = Math.min(maxHeight, 760);
    let pageWidth = Math.round(pageHeight * aspectRatio);
    if (pageWidth > maxWidth) {
      pageWidth = Math.floor(maxWidth);
      pageHeight = Math.round(pageWidth / aspectRatio);
    }
    return { width: pageWidth, height: pageHeight };
  }

  const maxTotalWidth = Math.max(480, vw - 120);
  const maxHeight = Math.max(360, vh - 156);

  let pageHeight = Math.min(maxHeight, 740);
  let pageWidth = Math.round(pageHeight * aspectRatio);

  if (pageWidth * 2 > maxTotalWidth) {
    pageWidth = Math.floor(maxTotalWidth / 2);
    pageHeight = Math.round(pageWidth / aspectRatio);
  }

  return { width: pageWidth, height: pageHeight };
}

function stripOAuthUrlParams(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    const hadAuthParams =
      url.searchParams.has('code') ||
      url.searchParams.has('error') ||
      url.searchParams.has('error_description') ||
      url.hash.includes('access_token=') ||
      url.hash.includes('refresh_token=');
    if (hadAuthParams) {
      url.searchParams.delete('code');
      url.searchParams.delete('error');
      url.searchParams.delete('error_description');
      window.history.replaceState({}, document.title, url.pathname + url.search);
    }
  } catch {
    // ignore URL manipulation issues
  }
}

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [authInitialized, setAuthInitialized] = useState(!isSupabaseConfigured);
  const [authOpen, setAuthOpen] = useState(false);

  const [books, setBooks] = useState<BookMeta[]>([]);
  const [isLibraryLoading, setIsLibraryLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [muted, setMuted] = useState<boolean>(() => bookAudio.isMuted());
  const [theme, setTheme] = useState<ReaderTheme>(() => {
    try {
      const saved = localStorage.getItem('folio-reader-theme') as ReaderTheme | null;
      if (saved === 'paper' || saved === 'sepia' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'paper';
  });

  const [geminiSettings, setGeminiSettings] = useState<GeminiSettings>(() =>
    loadGeminiSettings()
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [session, setSession] = useState<ActiveSession | null>(null);
  const [viewport, setViewport] = useState({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  });

  // Track primitive userId so token refreshes never reset the shelf or flash demo state
  const userId = user?.id ?? null;

  // 1-second debounced reading progress sync timer
  const syncTimerRef = useRef<number | null>(null);
  const pendingProgressRef = useRef<{
    bookId: string;
    page: number;
    pageCount: number;
    isCloud: boolean;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3400);
  }, []);

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Flush any pending debounced progress write cleanly
  const flushPendingProgress = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const pending = pendingProgressRef.current;
    pendingProgressRef.current = null;
    if (!pending) return;

    if (pending.isCloud) {
      void syncCloudBookProgress(pending.bookId, pending.page, pending.pageCount);
    } else {
      const pct = computeProgress(pending.page, pending.pageCount);
      void updateBookProgress(pending.bookId, pending.page, pct);
    }
  }, []);

  useEffect(() => {
    window.addEventListener('pagehide', flushPendingProgress);
    return () => {
      window.removeEventListener('pagehide', flushPendingProgress);
      flushPendingProgress();
    };
  }, [flushPendingProgress]);

  // Robust Supabase Auth session restoration + iOS PWA visibility token refresh
  useEffect(() => {
    if (!supabase) return;

    let mounted = true;
    let settled = false;

    const client = supabase;

    // Official Supabase v2 pattern: listen to onAuthStateChange (fires INITIAL_SESSION first)
    const { data: listener } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;

      if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') {
        settled = true;
        setUser((prev) =>
          prev?.id === nextSession?.user?.id ? prev : nextSession?.user ?? null
        );
        setAuthInitialized(true);
        if (event === 'SIGNED_IN') {
          setErrorBanner(null);
          stripOAuthUrlParams();
        }
      } else if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        // Keep session alive silently without flashing or reloading books
        if (nextSession?.user) {
          setUser((prev) =>
            prev?.id === nextSession.user.id ? prev : nextSession.user
          );
        }
      } else if (event === 'SIGNED_OUT') {
        settled = true;
        setUser(null);
        setSession(null);
        setBooks([]);
        setErrorBanner(null);
        setAuthInitialized(true);
      }
    });

    // Safety fallback if INITIAL_SESSION hasn't settled quickly (e.g. cold mobile restore)
    void client.auth.getSession().then(({ data, error }) => {
      if (!mounted || settled) return;
      if (error) {
        console.warn('Session restore warning:', error.message);
      }
      setUser(data.session?.user ?? null);
      setAuthInitialized(true);
      if (data.session?.user) {
        stripOAuthUrlParams();
      }
    });

    // Keep auto-refresh active while foregrounded on Mac, iPhone, and iPad
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void client.auth.startAutoRefresh();
      } else {
        void client.auth.stopAutoRefresh();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    void client.auth.startAutoRefresh();

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Load ONLY sample demo books for signed-out visitors
  const loadSampleDemoBooks = useCallback(async (): Promise<BookMeta[]> => {
    try {
      const existing = await getAllBookMeta();
      const onlySamples = existing.filter((b) => b.isSample);
      if (isSupabaseConfigured) {
        if (onlySamples.length > 0) return onlySamples;
        const samples = await createSampleBooks();
        for (const rec of samples) {
          await saveBookRecord(rec);
        }
        markSamplesSeeded();
        return samples.map(({ pdfData: _p, ...meta }) => meta);
      }

      // Non-Supabase local-only fallback
      const localOnly = existing.filter((b) => !b.isCloud);
      if (localOnly.length === 0 && !hasSeededSamples()) {
        const samples = await createSampleBooks();
        for (const rec of samples) {
          await saveBookRecord(rec);
        }
        markSamplesSeeded();
        const refreshed = await getAllBookMeta();
        return refreshed.filter((b) => !b.isCloud);
      }
      return localOnly;
    } catch (err) {
      console.error('Failed to initialize sample shelf:', err);
      return [];
    }
  }, []);

  // Strict library isolation keyed ONLY by primitive userId
  useEffect(() => {
    if (!authInitialized) return;
    let cancelled = false;

    async function loadLibrary() {
      // Immediately clear previous user's/demo books so they NEVER mix or flash
      setBooks([]);
      setIsLibraryLoading(true);
      setErrorBanner(null);

      try {
        if (isSupabaseConfigured && userId) {
          // Purge any cached cloud PDFs from a different user account
          try {
            await clearCloudBookCache(userId);
          } catch {
            // non-fatal
          }
          const cloudBooks = await fetchUserCloudBooks(userId);
          if (!cancelled) {
            setBooks(cloudBooks);
          }
        } else {
          // Signed out: clear any signed-in cloud PDFs cached locally
          if (isSupabaseConfigured) {
            try {
              await clearCloudBookCache(null);
            } catch {
              // non-fatal
            }
          }
          const demoBooks = await loadSampleDemoBooks();
          if (!cancelled) {
            setBooks(demoBooks);
          }
        }
      } catch (err) {
        console.error('Library load failed:', err);
        if (!cancelled) {
          setBooks([]); // Never fall back to demo books when signed in!
          setErrorBanner(
            formatErrorMessage(
              err,
              'Could not load your bookshelf from Supabase. Check your connection and try refreshing.'
            )
          );
        }
      } finally {
        if (!cancelled) {
          setIsLibraryLoading(false);
        }
      }
    }

    void loadLibrary();
    return () => {
      cancelled = true;
    };
  }, [authInitialized, userId, loadSampleDemoBooks]);

  const handleToggleMute = useCallback(() => {
    setMuted(bookAudio.toggleMute());
  }, []);

  const handleChangeTheme = useCallback((next: ReaderTheme) => {
    setTheme(next);
    try {
      localStorage.setItem('folio-reader-theme', next);
    } catch {
      // ignore
    }
  }, []);

  const handleSaveSettings = useCallback(
    (next: GeminiSettings) => {
      saveGeminiSettings(next);
      setGeminiSettings(next);
      showToast(
        next.apiKey
          ? 'Using your personal Gemini API key (local).'
          : 'Using secure server AI proxy.'
      );
    },
    [showToast]
  );

  // Upload PDFs: to Supabase cloud when signed in, with real visible errors on failure
  const handleUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      if (isSupabaseConfigured && !userId) {
        setAuthOpen(true);
        return;
      }

      const list = Array.from(files).filter(
        (f) =>
          f.type === 'application/pdf' ||
          f.name.toLowerCase().endsWith('.pdf')
      );

      if (list.length === 0) {
        setErrorBanner('Please choose a valid PDF file (.pdf).');
        return;
      }

      setErrorBanner(null);
      setIsUploading(true);
      const newlyAdded: BookMeta[] = [];
      const errors: string[] = [];

      for (const file of list) {
        try {
          if (isSupabaseConfigured && userId) {
            const meta = await uploadCloudBook(userId, file);
            newlyAdded.push(meta);
          } else {
            const arrayBuffer = await file.arrayBuffer();
            const info = await extractBookInfo(arrayBuffer.slice(0), file.name);
            const id = `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const now = Date.now();
            const record = {
              id,
              title: info.title,
              author: info.author,
              fileName: file.name,
              pageCount: info.pageCount,
              aspectRatio: info.aspectRatio,
              coverDataUrl: info.coverDataUrl,
              fileSize: arrayBuffer.byteLength,
              lastPage: 1,
              progress: 0,
              createdAt: now,
              lastOpenedAt: now,
              spineHue: info.spineHue,
              pdfData: arrayBuffer,
            };
            await saveBookRecord(record);
            const { pdfData: _p, ...meta } = record;
            newlyAdded.push(meta);
          }
        } catch (err) {
          console.error(`Failed to upload ${file.name}:`, err);
          errors.push(`"${file.name}": ${formatErrorMessage(err, 'Upload failed.')}`);
        }
      }

      if (newlyAdded.length > 0) {
        setBooks((prev) => [...newlyAdded, ...prev]);
        bookAudio.playPickUp();
        showToast(
          newlyAdded.length === 1
            ? isSupabaseConfigured
              ? 'Uploaded and synced to your cloud shelf.'
              : 'Added book to your wooden shelf.'
            : `Added ${newlyAdded.length} books to your shelf.`
        );
      }

      if (errors.length > 0) {
        setErrorBanner(errors.join(' | '));
      }

      setIsUploading(false);
    },
    [showToast, userId]
  );

  // Delete book (DB row + Storage files when cloud-synced)
  const handleDeleteBook = useCallback(
    async (book: BookMeta) => {
      try {
        setErrorBanner(null);
        if (book.isCloud && isSupabaseConfigured && userId) {
          await deleteCloudBook(book);
        } else {
          await deleteBookRecord(book.id);
        }
        setBooks((prev) => prev.filter((b) => b.id !== book.id));
        showToast(`Removed "${book.title}".`);
      } catch (err) {
        console.error('Delete failed:', err);
        setErrorBanner(`Could not delete "${book.title}": ${formatErrorMessage(err, 'Please try again.')}`);
      }
    },
    [showToast, userId]
  );

  // Lift book off shelf & preload PDF (from same-user local cache or private Supabase Storage)
  const handleSelectBook = useCallback(
    async (book: BookMeta, rect: ShelfRect) => {
      setErrorBanner(null);
      bookAudio.playPickUp();
      setSession({
        book,
        originRect: rect,
        phase: 'lifting',
        pdfDoc: null,
      });

      try {
        let pdfBytes: ArrayBuffer;
        if (book.isCloud && book.pdfPath) {
          pdfBytes = await loadCloudBookPdfData(book);
        } else {
          const record = await getBookRecord(book.id);
          if (!record) {
            throw new Error('Book data not found locally.');
          }
          pdfBytes = record.pdfData;
        }

        const doc = await loadPdfDocument(pdfBytes);
        setSession((prev) => {
          if (!prev || prev.book.id !== book.id) {
            void doc.destroy();
            return prev;
          }
          return { ...prev, pdfDoc: doc };
        });
      } catch (err) {
        console.error('Failed to open PDF:', err);
        setErrorBanner(formatErrorMessage(err, 'Failed to open PDF document.'));
        setSession(null);
      }
    },
    []
  );

  const handleReachedCenter = useCallback(() => {
    setSession((prev) => (prev && prev.phase === 'lifting' ? { ...prev, phase: 'centered' } : prev));
  }, []);

  const handleTapCoverToOpen = useCallback(() => {
    setSession((prev) => {
      if (!prev || prev.phase !== 'centered') return prev;
      bookAudio.playBookOpen();
      return { ...prev, phase: 'opening' };
    });
  }, []);

  const handleOpenAnimationComplete = useCallback(() => {
    setSession((prev) => {
      if (!prev || prev.phase !== 'opening' || !prev.pdfDoc) return prev;
      return { ...prev, phase: 'reading' };
    });
  }, []);

  useEffect(() => {
    if (session?.phase === 'opening' && session.pdfDoc) {
      const timer = window.setTimeout(() => {
        setSession((prev) =>
          prev && prev.phase === 'opening' && prev.pdfDoc ? { ...prev, phase: 'reading' } : prev
        );
      }, 900);
      return () => window.clearTimeout(timer);
    }
  }, [session?.phase, session?.pdfDoc]);

  const handleCloseToShelf = useCallback(() => {
    flushPendingProgress();
    bookAudio.playBookClose();
    setSession((prev) => {
      if (!prev) return null;
      const slotEl = document.querySelector(`[data-book-slot-id="${prev.book.id}"]`) as HTMLElement | null;
      const gapEl = slotEl?.querySelector('.book-empty-gap') as HTMLElement | null;
      const rect = (gapEl ?? slotEl)?.getBoundingClientRect();
      return {
        ...prev,
        originRect: rect
          ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
          : prev.originRect,
        phase: 'closing',
      };
    });
  }, [flushPendingProgress]);

  const handleCloseAnimationComplete = useCallback(() => {
    setSession((prev) => {
      if (prev?.pdfDoc) {
        void prev.pdfDoc.cleanup();
        void prev.pdfDoc.destroy();
      }
      return null;
    });
  }, []);

  // Debounced (1 second) reading progress sync to Supabase + instant UI update
  const handleUpdateProgress = useCallback(
    (lastPdfPage: number) => {
      if (!session) return;
      const { id, pageCount, isCloud } = session.book;
      const pct = computeProgress(lastPdfPage, pageCount);

      setBooks((prev) =>
        prev.map((b) =>
          b.id === id
            ? { ...b, lastPage: lastPdfPage, progress: pct, lastOpenedAt: Date.now() }
            : b
        )
      );

      // Don't write sample read-only demo progress when signed out
      if (isSupabaseConfigured && !userId && session.book.isSample) {
        return;
      }

      pendingProgressRef.current = {
        bookId: id,
        page: lastPdfPage,
        pageCount,
        isCloud: Boolean(isCloud && isSupabaseConfigured && userId),
      };

      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }

      syncTimerRef.current = window.setTimeout(() => {
        flushPendingProgress();
      }, 1000);
    },
    [flushPendingProgress, session, userId]
  );

  const isPortrait = viewport.w < 768;
  const targetPageSize = useMemo(() => {
    const ratio = session?.book.aspectRatio ?? 0.74;
    return computePageSize(ratio, viewport.w, viewport.h, isPortrait);
  }, [session?.book.aspectRatio, viewport.w, viewport.h, isPortrait]);

  return (
    <>
      <Bookshelf
        books={books}
        activeBookId={session?.book.id ?? null}
        muted={muted}
        hasApiKey={Boolean(geminiSettings.apiKey.trim())}
        isUploading={isUploading}
        isLibraryLoading={isLibraryLoading}
        authInitialized={authInitialized}
        errorMessage={errorBanner}
        user={user}
        supabaseReady={isSupabaseConfigured}
        onDismissError={() => setErrorBanner(null)}
        onToggleMute={handleToggleMute}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onUploadFiles={(files) => void handleUploadFiles(files)}
        onSelectBook={(book, rect) => void handleSelectBook(book, rect)}
        onDeleteBook={(book) => void handleDeleteBook(book)}
      />

      <AnimatePresence>
        {session && session.phase !== 'reading' && (
          <BookOpeningStage
            key={`stage-${session.book.id}`}
            book={session.book}
            originRect={session.originRect}
            phase={session.phase}
            targetPageSize={targetPageSize}
            isPortrait={isPortrait}
            onReachedCenter={handleReachedCenter}
            onTapCoverToOpen={handleTapCoverToOpen}
            onOpenAnimationComplete={handleOpenAnimationComplete}
            onCloseToShelf={handleCloseToShelf}
            onCloseAnimationComplete={handleCloseAnimationComplete}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {session && session.phase === 'reading' && session.pdfDoc && (
          <BookReader
            key={`reader-${session.book.id}`}
            book={session.book}
            pdfDoc={session.pdfDoc}
            pageSize={targetPageSize}
            isPortrait={isPortrait}
            theme={theme}
            muted={muted}
            geminiSettings={geminiSettings}
            onChangeTheme={handleChangeTheme}
            onToggleMute={handleToggleMute}
            onOpenSettings={() => setSettingsOpen(true)}
            onUpdateProgress={handleUpdateProgress}
            onClose={handleCloseToShelf}
          />
        )}
      </AnimatePresence>

      <AiSettingsModal
        open={settingsOpen}
        settings={geminiSettings}
        onSave={handleSaveSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <AuthModal
        open={authOpen}
        user={user}
        onClose={() => setAuthOpen(false)}
        onSignedOut={() => {
          setSession(null);
          void clearCloudBookCache(null);
          showToast('Signed out. Showing demo shelf.');
        }}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            style={{
              position: 'fixed',
              bottom: 'max(22px, env(safe-area-inset-bottom))',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 180,
              maxWidth: 'calc(100vw - 32px)',
              textAlign: 'center',
              padding: '10px 18px',
              borderRadius: 999,
              background: 'rgba(34, 24, 16, 0.92)',
              backdropFilter: 'blur(12px)',
              color: '#f8efe2',
              fontSize: 13,
              fontWeight: 500,
              border: '1px solid rgba(255, 232, 198, 0.2)',
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.28)',
              pointerEvents: 'none',
            }}
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default App;
