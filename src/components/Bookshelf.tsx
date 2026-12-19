import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  BookOpen,
  Cloud,
  Plus,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import type { BookMeta, ShelfRect } from '../types';

interface BookshelfProps {
  books: BookMeta[];
  activeBookId: string | null;
  muted: boolean;
  hasApiKey: boolean;
  isUploading: boolean;
  isLibraryLoading: boolean;
  authInitialized: boolean;
  errorMessage: string | null;
  user: User | null;
  supabaseReady: boolean;
  onDismissError: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onOpenAuth: () => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onSelectBook: (book: BookMeta, rect: ShelfRect) => void;
  onDeleteBook: (book: BookMeta) => void;
}

/** Exact responsive shelf columns: 2 (<640px), 3 (640–1024px), 4 (>1024px) */
function getBooksPerRow(width: number): number {
  if (width > 1024) return 4;
  if (width >= 640) return 3;
  return 2;
}

export const Bookshelf: React.FC<BookshelfProps> = ({
  books,
  activeBookId,
  muted,
  hasApiKey,
  isUploading,
  isLibraryLoading,
  authInitialized,
  errorMessage,
  user,
  supabaseReady,
  onDismissError,
  onToggleMute,
  onOpenSettings,
  onOpenAuth,
  onUploadFiles,
  onSelectBook,
  onDeleteBook,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(
    typeof window !== 'undefined' ? window.innerWidth : 1100
  );
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const handleResize = () => setContainerWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const booksPerRow = getBooksPerRow(containerWidth);
  const isMobile = containerWidth < 640;

  type ShelfSlotItem = { kind: 'book'; book: BookMeta } | { kind: 'add' };
  const rows = useMemo(() => {
    const items: ShelfSlotItem[] = [
      ...books.map((b) => ({ kind: 'book' as const, book: b })),
      { kind: 'add' as const },
    ];
    const chunked: ShelfSlotItem[][] = [];
    for (let i = 0; i < items.length; i += booksPerRow) {
      chunked.push(items.slice(i, i + booksPerRow));
    }
    while (chunked.length < 2) {
      chunked.push([]);
    }
    return chunked;
  }, [books, booksPerRow]);

  const handleBookClick = (book: BookMeta, el: HTMLElement | null) => {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    onSelectBook(book, {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    });
  };

  const handleAddTrigger = () => {
    if (supabaseReady && !user) {
      onOpenAuth();
      return;
    }
    fileInputRef.current?.click();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (supabaseReady && !user) {
      onOpenAuth();
      return;
    }
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!dragOver) setDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setDragOver(false);
  };

  const isDimmed = activeBookId !== null;
  const isReadOnlyDemo = supabaseReady && authInitialized && !user;
  const isSignedInEmpty =
    supabaseReady && authInitialized && Boolean(user) && !isLibraryLoading && books.length === 0;

  return (
    <div
      className="library-room"
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      style={{
        filter: isDimmed ? 'brightness(0.42) blur(4px) saturate(0.75)' : 'none',
        pointerEvents: isDimmed ? 'none' : 'auto',
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onUploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Frosted Library Header with safe-area notch support */}
      <header className="shelf-header">
        <div className="shelf-header-inner">
          <div className="brand-lockup">
            <span className="brand-title">Folio</span>
            <span className="brand-subtitle hide-xs">Library</span>
          </div>

          <div className="toolbar-actions">
            {supabaseReady && authInitialized && (
              <button
                type="button"
                className="pill-btn"
                onClick={onOpenAuth}
                title={user ? `Signed in as ${user.email}` : 'Sign in to sync your books'}
              >
                {user ? (
                  <>
                    <UserCheck size={14} style={{ color: '#3b7148' }} />
                    <span className="hide-xs">
                      {user.email?.split('@')[0]?.slice(0, 14) || 'Synced'}
                    </span>
                  </>
                ) : (
                  <>
                    <Cloud size={14} />
                    <span>Sign In</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              className="pill-btn"
              onClick={onOpenSettings}
              title="AI Settings (optional BYOK Gemini API key)"
            >
              <Sparkles
                size={14}
                style={{ color: hasApiKey ? '#9f6a34' : '#7b6047' }}
              />
              <span className="hide-xs">{hasApiKey ? 'BYOK' : 'AI'}</span>
              <Settings2 size={13} style={{ opacity: 0.65 }} />
            </button>

            <button
              type="button"
              className="pill-btn icon-only"
              onClick={onToggleMute}
              title={muted ? 'Unmute page & cover sounds' : 'Mute sound effects'}
              aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            >
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>

            <button
              type="button"
              className="pill-btn primary"
              onClick={handleAddTrigger}
              disabled={isUploading}
            >
              <Plus size={15} />
              <span>{isUploading ? 'Syncing…' : isMobile ? 'Add' : 'Add PDF'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Wooden Bookshelf Cabinet */}
      <main className="shelf-cabinet">
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            padding: isMobile ? '22px 6px 0' : '28px 18px 0',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h1
              style={{
                margin: 0,
                fontFamily: 'var(--font-serif)',
                fontSize: isMobile ? 25 : 29,
                fontWeight: 500,
                letterSpacing: '-0.015em',
                color: '#342214',
              }}
            >
              Reading Room
            </h1>
            <p
              style={{
                margin: '4px 0 0',
                fontSize: isMobile ? 12.5 : 13,
                color: '#6f553c',
                lineHeight: 1.4,
              }}
            >
              {!authInitialized || isLibraryLoading
                ? 'Restoring your bookshelf…'
                : isReadOnlyDemo
                  ? 'Demo shelf · Sign in to upload PDFs and sync across devices'
                  : user
                    ? books.length === 0
                      ? 'Your personal cloud shelf is empty — add your first PDF'
                      : `${books.length} ${books.length === 1 ? 'volume' : 'volumes'} synced privately to your cloud shelf`
                    : `${books.length} ${books.length === 1 ? 'volume' : 'volumes'} saved on this shelf · Drop any PDF to add`}
            </p>
          </div>
        </div>

        {/* Persistent, dismissible real error banner (upload / DB / storage / auth errors) */}
        {errorMessage && (
          <div
            role="alert"
            style={{
              margin: '18px 16px 0',
              padding: '12px 14px',
              borderRadius: 12,
              background: 'rgba(168, 44, 34, 0.1)',
              border: '1px solid rgba(168, 44, 34, 0.28)',
              color: '#6d1e17',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 10,
              fontSize: 13,
              lineHeight: 1.45,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9, minWidth: 0 }}>
              <AlertCircle size={16} style={{ marginTop: 2, flexShrink: 0 }} />
              <div style={{ wordBreak: 'break-word' }}>{errorMessage}</div>
            </div>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss error"
              style={{
                border: 'none',
                background: 'transparent',
                color: '#6d1e17',
                cursor: 'pointer',
                padding: 2,
                flexShrink: 0,
              }}
            >
              <X size={15} />
            </button>
          </div>
        )}

        {!authInitialized || isLibraryLoading ? (
          /* Warm shelf skeleton while restoring Supabase session (prevents signed-out/demo flash) */
          <section className="shelf-row-wrapper" aria-busy="true" aria-label="Loading bookshelf">
            <div
              className="shelf-books"
              style={{
                gridTemplateColumns: `repeat(${booksPerRow}, minmax(0, 1fr))`,
              }}
            >
              {Array.from({ length: Math.min(3, booksPerRow) }).map((_, i) => (
                <div key={i} className="book-slot">
                  <div
                    className="shimmer-line"
                    style={{
                      width: isMobile ? 124 : 150,
                      height: isMobile ? 168 : 204,
                      borderRadius: '3px 6px 6px 3px',
                    }}
                  />
                  <div className="book-label-caption">
                    <div className="shimmer-line" style={{ width: 92, height: 10, margin: '0 auto' }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="wooden-plank" aria-hidden="true">
              <div className="wooden-plank-top" />
              <div className="wooden-plank-front" />
            </div>
          </section>
        ) : isSignedInEmpty ? (
          /* Clean empty-shelf state for brand-new or empty signed-in users */
          <>
            <section className="shelf-row-wrapper" aria-label="Empty bookshelf">
              <div
                style={{
                  position: 'relative',
                  zIndex: 2,
                  padding: isMobile ? '28px 18px 24px' : '42px 24px 30px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    maxWidth: 420,
                    width: '100%',
                    padding: isMobile ? '26px 20px' : '32px 28px',
                    borderRadius: 18,
                    background: 'rgba(255, 251, 244, 0.72)',
                    backdropFilter: 'blur(10px)',
                    border: '1px dashed rgba(126, 78, 36, 0.34)',
                    boxShadow: '0 14px 32px -14px rgba(58, 34, 14, 0.24)',
                  }}
                >
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 999,
                      margin: '0 auto 14px',
                      background: 'rgba(133, 86, 50, 0.14)',
                      color: '#6e4320',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Upload size={22} />
                  </div>
                  <h2
                    style={{
                      margin: '0 0 6px',
                      fontFamily: 'var(--font-serif)',
                      fontSize: 24,
                      fontWeight: 500,
                      color: '#322114',
                    }}
                  >
                    Add your first PDF
                  </h2>
                  <p
                    style={{
                      margin: '0 0 20px',
                      fontSize: 13.5,
                      color: '#6f553c',
                      lineHeight: 1.5,
                    }}
                  >
                    Your personal cloud shelf is fresh and empty. Upload a PDF (or drop it here) to extract its 3D cover and sync across Mac, iPhone, and iPad.
                  </p>
                  <button
                    type="button"
                    className="pill-btn primary"
                    style={{ height: 42, padding: '0 22px', fontSize: 14 }}
                    onClick={handleAddTrigger}
                    disabled={isUploading}
                  >
                    <Plus size={16} />
                    <span>{isUploading ? 'Uploading PDF…' : 'Choose PDF'}</span>
                  </button>
                </div>
              </div>
              <div className="wooden-plank" aria-hidden="true">
                <div className="wooden-plank-top" />
                <div className="wooden-plank-front" />
              </div>
            </section>
            <section className="shelf-row-wrapper" aria-hidden="true">
              <div style={{ height: isMobile ? 96 : 130 }} />
              <div className="wooden-plank">
                <div className="wooden-plank-top" />
                <div className="wooden-plank-front" />
              </div>
            </section>
          </>
        ) : rows.map((rowItems, rowIndex) => (
          <section key={rowIndex} className="shelf-row-wrapper" aria-label={`Shelf row ${rowIndex + 1}`}>
            <div
              className="shelf-books"
              style={{
                gridTemplateColumns: `repeat(${booksPerRow}, minmax(0, 1fr))`,
              }}
            >
              {rowItems.map((item) => {
                if (item.kind === 'add') {
                  const slotW = isMobile ? 130 : 152;
                  const slotH = Math.round(slotW / 0.74);
                  return (
                    <div key="add-slot" className="book-slot" style={{ paddingBottom: 2 }}>
                      <button
                        type="button"
                        className="upload-book-slot"
                        style={{ width: slotW, height: slotH }}
                        onClick={handleAddTrigger}
                        disabled={isUploading}
                      >
                        <div
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: 999,
                            background: 'rgba(133, 86, 50, 0.14)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {isReadOnlyDemo ? <Cloud size={18} /> : <Upload size={18} />}
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>
                          {isUploading
                            ? 'Uploading…'
                            : isReadOnlyDemo
                              ? 'Sign in to add'
                              : 'Add a PDF'}
                        </span>
                        <span style={{ fontSize: 11, opacity: 0.72, lineHeight: 1.35 }}>
                          {isReadOnlyDemo
                            ? 'Sync books across Mac & iOS'
                            : 'Page 1 becomes its 3D cover'}
                        </span>
                      </button>
                      <div
                        className="book-label-caption"
                        style={{ opacity: 0, pointerEvents: 'none' }}
                        aria-hidden="true"
                      >
                        <div className="book-label-title">&nbsp;</div>
                        <div className="book-label-meta">&nbsp;</div>
                      </div>
                    </div>
                  );
                }

                const { book } = item;
                const isPulled = activeBookId === book.id;
                const baseHeight = isMobile ? 176 : 212;
                const coverWidth = Math.min(
                  isMobile ? 142 : 164,
                  Math.max(isMobile ? 112 : 126, Math.round(baseHeight * book.aspectRatio))
                );
                const coverHeight = Math.round(coverWidth / book.aspectRatio);
                const progressPct =
                  typeof book.progress === 'number'
                    ? book.progress
                    : book.pageCount > 1
                      ? Math.round(((book.lastPage || 1) / book.pageCount) * 100)
                      : 100;
                const canDelete = !isReadOnlyDemo;

                return (
                  <motion.div
                    key={book.id}
                    className="book-slot"
                    data-book-slot-id={book.id}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div
                      style={{
                        position: 'relative',
                        width: coverWidth,
                        height: coverHeight,
                      }}
                    >
                      {isPulled ? (
                        <div
                          className="book-empty-gap"
                          style={{
                            width: coverWidth,
                            height: coverHeight,
                          }}
                          aria-label={`${book.title} is currently open`}
                        >
                          <BookOpen size={18} style={{ opacity: 0.42 }} />
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="book-item-trigger"
                            aria-label={`Open ${book.title}`}
                            onClick={(e) => handleBookClick(book, e.currentTarget)}
                            style={{ width: coverWidth, height: coverHeight }}
                          >
                            <div
                              className="book-3d-shell"
                              style={{
                                width: coverWidth,
                                height: coverHeight,
                                backgroundColor: book.spineHue || '#3a3028',
                              }}
                            >
                              <div className="book-cover-face">
                                {book.coverDataUrl ? (
                                  <img
                                    src={book.coverDataUrl}
                                    alt={book.title}
                                    draggable={false}
                                    loading="lazy"
                                  />
                                ) : (
                                  <div
                                    style={{
                                      width: '100%',
                                      height: '100%',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      padding: 12,
                                      textAlign: 'center',
                                      fontFamily: 'var(--font-serif)',
                                      fontSize: 15,
                                      color: '#f5efe3',
                                    }}
                                  >
                                    {book.title}
                                  </div>
                                )}
                                <div className="book-spine-overlay" />
                              </div>

                              <div className="book-page-edges" />

                              {book.lastPage > 1 && <div className="book-ribbon" />}
                            </div>
                          </button>

                          <div className="book-shelf-shadow" />

                          {canDelete && (
                            <button
                              type="button"
                              className="book-delete-btn"
                              title="Remove from shelf"
                              aria-label={`Remove ${book.title} from shelf`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteBook(book);
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    <div
                      className="book-label-caption"
                      style={{ opacity: isPulled ? 0.35 : 0.94 }}
                    >
                      <div className="book-label-title" title={book.title}>
                        {book.title}
                      </div>
                      <div className="book-label-meta">
                        {book.pageCount} {book.pageCount === 1 ? 'page' : 'pages'}
                        {book.lastPage > 1 ? ` · ${progressPct}%` : ''}
                      </div>
                    </div>
                  </motion.div>
                );
              })}

              {rowItems.length === 0 && (
                <div style={{ height: isMobile ? 120 : 150, gridColumn: '1 / -1' }} />
              )}
            </div>

            <div className="wooden-plank" aria-hidden="true">
              <div className="wooden-plank-top" />
              <div className="wooden-plank-front" />
            </div>
          </section>
        ))
        }
      </main>

      {dragOver && (
        <div className="drop-overlay">
          <div className="drop-overlay-card">
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 999,
                margin: '0 auto 14px',
                background: 'rgba(158, 107, 56, 0.14)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#7c4c20',
              }}
            >
              <Upload size={26} />
            </div>
            <h2
              style={{
                margin: '0 0 6px',
                fontFamily: 'var(--font-serif)',
                fontSize: 24,
                fontWeight: 500,
              }}
            >
              Place on your bookshelf
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, color: '#6b5139' }}>
              Release PDF files to extract Page 1 covers and sync them to your shelf.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
