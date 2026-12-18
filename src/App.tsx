import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { User } from '@supabase/supabase-js';
import type { BookMeta, GeminiSettings, ReaderTheme, ShelfRect } from './types';
import {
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
import { isSupabaseConfigured, supabase } from './lib/supabase';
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
    // Full single-page reading layout on iPhone / narrow screens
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

  // Two-page open spread on iPad / tablet / desktop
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

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [authInitialized, setAuthInitialized] = useState(!isSupabaseConfigured);
  const [authOpen, setAuthOpen] = useState(false);

  const [books, setBooks] = useState<BookMeta[]>([]);
  const [isUploading, setIsUploading] = useState(false);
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

  // 1-second debounced reading progress sync timer
  const syncTimerRef = useRef<number | null>(null);
  const pendingProgressRef = useRef<{ bookId: string; page: number; pageCount: number; isCloud: boolean } | null>(null);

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

  // Listen to Supabase Auth session changes
  useEffect(() => {
    if (!supabase) return;

    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setUser(data.session?.user ?? null);
        setAuthInitialized(true);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (mounted) {
        setUser(nextSession?.user ?? null);
        setAuthInitialized(true);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Load sample demo shelf when signed out (or unconfigured), OR per-user cloud shelf when signed in
  const loadSampleDemoBooks = useCallback(async () => {
    try {
      const existing = await getAllBookMeta();
      const samplesOnly = existing.filter((b) => b.isSample || !b.isCloud);
      if (samplesOnly.length === 0 && !hasSeededSamples()) {
        const samples = await createSampleBooks();
        for (const rec of samples) {
          await saveBookRecord(rec);
        }
        markSamplesSeeded();
        const refreshed = await getAllBookMeta();
        return refreshed.filter((b) => !isSupabaseConfigured || b.isSample);
      }
      if (isSupabaseConfigured) {
        // When signed out with Supabase enabled, keep demo shelf strictly sample books
        const onlySamples = existing.filter((b) => b.isSample);
        if (onlySamples.length > 0) return onlySamples;
        const samples = await createSampleBooks();
        for (const rec of samples) {
          await saveBookRecord(rec);
        }
        return samples.map(({ pdfData: _p, ...meta }) => meta);
      }
      return samplesOnly;
    } catch (err) {
      console.error('Failed to initialize sample shelf:', err);
      return [];
    }
  }, []);

  useEffect(() => {
    if (!authInitialized) return;
    let cancelled = false;

    async function loadLibrary() {
      try {
        if (isSupabaseConfigured && user) {
          const cloudBooks = await fetchUserCloudBooks(user.id);
          if (!cancelled) {
            setBooks(cloudBooks);
          }
        } else {
          const demoBooks = await loadSampleDemoBooks();
          if (!cancelled) {
            setBooks(demoBooks);
          }
        }
      } catch (err) {
        console.error('Library load failed:', err);
        if (!cancelled) {
          showToast('Could not load library. Check your connection or Supabase config.');
        }
      }
    }

    void loadLibrary();
    return () => {
      cancelled = true;
    };
  }, [authInitialized, user, loadSampleDemoBooks, showToast]);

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

  // Upload PDFs: to Supabase cloud when signed in, or IndexedDB when Supabase isn't configured
  const handleUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      if (isSupabaseConfigured && !user) {
        setAuthOpen(true);
        return;
      }

      const list = Array.from(files).filter(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );
      if (list.length === 0) {
        showToast('Please select valid PDF files.');
        return;
      }

      setIsUploading(true);
      const newlyAdded: BookMeta[] = [];

      for (const file of list) {
        try {
          if (isSupabaseConfigured && user) {
            const meta = await uploadCloudBook(user.id, file);
            newlyAdded.push(meta);
          } else {
            const arrayBuffer = await file.arrayBuffer();
            const info = await extractBookInfo(arrayBuffer, file.name);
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
          showToast(
            err instanceof Error
              ? `Couldn't add "${file.name}": ${err.message}`
              : `Couldn't add "${file.name}".`
          );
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

      setIsUploading(false);
    },
    [showToast, user]
  );

  // Delete book (DB row + Storage files when cloud-synced)
  const handleDeleteBook = useCallback(
    async (book: BookMeta) => {
      try {
        if (book.isCloud && isSupabaseConfigured && user) {
          await deleteCloudBook(book);
        } else {
          await deleteBookRecord(book.id);
        }
        setBooks((prev) => prev.filter((b) => b.id !== book.id));
        showToast(`Removed "${book.title}".`);
      } catch (err) {
        console.error('Delete failed:', err);
        showToast('Could not remove book.');
      }
    },
    [showToast, user]
  );

  // Lift book off shelf & preload PDF (from local cache or private Supabase Storage)
  const handleSelectBook = useCallback(
    async (book: BookMeta, rect: ShelfRect) => {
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
        showToast(err instanceof Error ? err.message : 'Failed to open PDF document.');
        setSession(null);
      }
    },
    [showToast]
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
        // Fully destroy PDF.js document worker cache on close to reclaim RAM on iOS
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

      // Don't write sample read-only demo progress to cloud
      if (isSupabaseConfigured && !user && session.book.isSample) {
        return;
      }

      pendingProgressRef.current = {
        bookId: id,
        page: lastPdfPage,
        pageCount,
        isCloud: Boolean(isCloud && isSupabaseConfigured && user),
      };

      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }

      syncTimerRef.current = window.setTimeout(() => {
        flushPendingProgress();
      }, 1000);
    },
    [flushPendingProgress, session, user]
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
        user={user}
        supabaseReady={isSupabaseConfigured}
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
