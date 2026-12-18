import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import HTMLFlipBook, { type FlipBookRef } from 'react-pageflip';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Hand,
  Highlighter,
  Settings2,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  BookMeta,
  DefinitionResult,
  GeminiSettings,
  ReaderTheme,
  SelectionState,
  SummaryResult,
} from '../types';
import { getPagePlainText, type PDFDocumentProxy } from '../lib/pdf';
import { bookAudio } from '../lib/audio';
import {
  askAboutSpread,
  defineSelection,
  MissingApiKeyError,
  summarizeSpread,
} from '../lib/gemini';
import { EndpaperPage, PdfFlipPage } from './PdfFlipPage';
import { SummaryDrawer } from './SummaryDrawer';
import { DefinePopover } from './DefinePopover';

interface BookReaderProps {
  book: BookMeta;
  pdfDoc: PDFDocumentProxy;
  pageSize: { width: number; height: number };
  isPortrait: boolean;
  theme: ReaderTheme;
  muted: boolean;
  geminiSettings: GeminiSettings;
  onChangeTheme: (theme: ReaderTheme) => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onUpdateProgress: (lastPdfPage: number) => void;
  onClose: () => void;
}

type BookSlotDef =
  | { kind: 'endpaper'; variant: 'front' | 'back' }
  | { kind: 'pdf'; pageNumber: number };

const THEME_OPTIONS: { id: ReaderTheme; label: string; dot: string }[] = [
  { id: 'paper', label: 'Paper', dot: '#f5f0e6' },
  { id: 'sepia', label: 'Sepia', dot: '#e8d5b5' },
  { id: 'dark', label: 'Night', dot: '#23221f' },
];

export const BookReader: React.FC<BookReaderProps> = ({
  book,
  pdfDoc,
  pageSize,
  isPortrait,
  theme,
  muted,
  geminiSettings,
  onChangeTheme,
  onToggleMute,
  onOpenSettings,
  onUpdateProgress,
  onClose,
}) => {
  const flipBookRef = useRef<FlipBookRef | null>(null);
  const textCacheRef = useRef<Map<number, string>>(new Map());
  const prevFlipIdxRef = useRef<number>(0);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  // Build balanced pages list:
  // - Two-page spread (desktop/iPad): [Endpaper, Page 1, Page 2, ..., (Back Endpaper if odd)]
  // - Single-page portrait (iPhone): [Page 1, Page 2, ...] for generous readability
  const slots = useMemo<BookSlotDef[]>(() => {
    if (isPortrait) {
      const arr: BookSlotDef[] = [];
      for (let p = 1; p <= pdfDoc.numPages; p++) {
        arr.push({ kind: 'pdf', pageNumber: p });
      }
      return arr;
    }
    const arr: BookSlotDef[] = [{ kind: 'endpaper', variant: 'front' }];
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      arr.push({ kind: 'pdf', pageNumber: p });
    }
    if (arr.length % 2 !== 0) {
      arr.push({ kind: 'endpaper', variant: 'back' });
    }
    return arr;
  }, [pdfDoc.numPages, isPortrait]);

  const initialFlipIndex = useMemo(() => {
    if (isPortrait) {
      return Math.max(0, Math.min(slots.length - 1, (book.lastPage || 1) - 1));
    }
    if (book.lastPage <= 1) return 0;
    return Math.min(slots.length - 2, Math.floor(book.lastPage / 2) * 2);
  }, [book.lastPage, isPortrait, slots.length]);

  const [currentFlipIdx, setCurrentFlipIdx] = useState<number>(initialFlipIndex);
  useEffect(() => {
    prevFlipIdxRef.current = initialFlipIndex;
  }, [initialFlipIndex]);

  // Select mode defaults ON on desktop/iPad; touch users can still swipe cleanly!
  const [selectMode, setSelectMode] = useState(true);

  // Summary Drawer State
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [summaryCache, setSummaryCache] = useState<Map<string, SummaryResult>>(() => new Map());
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryNeedsKey, setSummaryNeedsKey] = useState(false);
  const [answer, setAnswer] = useState<{ question: string; text: string } | null>(null);
  const [answerLoading, setAnswerLoading] = useState(false);

  // Highlight-to-Define Popover State
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [defineExpanded, setDefineExpanded] = useState(false);
  const [defineLoading, setDefineLoading] = useState(false);
  const [defineError, setDefineError] = useState<string | null>(null);
  const [defineNeedsKey, setDefineNeedsKey] = useState(false);
  const [definition, setDefinition] = useState<DefinitionResult | null>(null);

  // Visible left & right PDF page numbers (1-indexed)
  const leftSlot = slots[currentFlipIdx];
  const rightSlot = isPortrait ? undefined : slots[currentFlipIdx + 1];
  const leftPdfPage = leftSlot?.kind === 'pdf' ? leftSlot.pageNumber : null;
  const rightPdfPage = rightSlot?.kind === 'pdf' ? rightSlot.pageNumber : null;

  const spreadKey = `${leftPdfPage ?? 'end'}-${rightPdfPage ?? 'single'}`;
  const spreadLabel = useMemo(() => {
    if (leftPdfPage && rightPdfPage) return `Pages ${leftPdfPage}–${rightPdfPage}`;
    if (leftPdfPage) return `Page ${leftPdfPage}`;
    if (rightPdfPage) return `Page ${rightPdfPage}`;
    return 'Endpaper';
  }, [leftPdfPage, rightPdfPage]);

  const currentSummary = summaryCache.get(spreadKey) ?? null;

  // Bounded LRU-style text cache (keeps memory lean even on 400+ page PDFs)
  const readCachedPageText = useCallback(
    async (pageNumber: number): Promise<string> => {
      const existing = textCacheRef.current.get(pageNumber);
      if (existing !== undefined) return existing;
      const text = await getPagePlainText(pdfDoc, pageNumber);
      if (textCacheRef.current.size > 24) {
        const firstKey = textCacheRef.current.keys().next().value;
        if (firstKey !== undefined) textCacheRef.current.delete(firstKey);
      }
      textCacheRef.current.set(pageNumber, text);
      return text;
    },
    [pdfDoc]
  );

  useEffect(() => {
    setSelection(null);
    setDefineExpanded(false);
    setDefinition(null);
    setDefineError(null);
    setAnswer(null);
  }, [spreadKey]);

  const handleFlip = useCallback(
    (e: { data: number | string }) => {
      const nextIdx = typeof e.data === 'number' ? e.data : parseInt(String(e.data), 10) || 0;
      const prevIdx = prevFlipIdxRef.current;
      if (nextIdx !== prevIdx) {
        bookAudio.playPageTurn(nextIdx > prevIdx ? 'next' : 'prev');
        prevFlipIdxRef.current = nextIdx;
      }
      setCurrentFlipIdx(nextIdx);

      const currentPage = isPortrait
        ? Math.min(pdfDoc.numPages, nextIdx + 1)
        : nextIdx + 1 <= pdfDoc.numPages
          ? nextIdx + 1
          : Math.min(nextIdx, pdfDoc.numPages);

      if (currentPage >= 1) {
        onUpdateProgress(currentPage);
      }
    },
    [isPortrait, onUpdateProgress, pdfDoc.numPages]
  );

  const flipPrev = useCallback(() => {
    try {
      flipBookRef.current?.pageFlip()?.flipPrev('bottom');
    } catch {
      // ignore if animation in progress
    }
  }, []);

  const flipNext = useCallback(() => {
    try {
      flipBookRef.current?.pageFlip()?.flipNext('bottom');
    } catch {
      // ignore if animation in progress
    }
  }, []);

  // Touch swipe handler for natural iPhone/iPad page turning without accidental scrolling
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start || e.changedTouches.length !== 1) return;

      // Don't flip if user just selected text for Define popover
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim().length > 1) return;

      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      const dt = Date.now() - start.time;

      if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.4 && dt < 650) {
        if (dx < 0) flipNext();
        else flipPrev();
      }
    },
    [flipNext, flipPrev]
  );

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        flipNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        flipPrev();
      } else if (e.key === 'Escape') {
        if (selection) {
          setSelection(null);
          window.getSelection()?.removeAllRanges();
        } else if (drawerOpen) {
          setDrawerOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, flipNext, flipPrev, onClose, selection]);

  // Listen for text selection for Highlight-to-Define popover
  useEffect(() => {
    if (!selectMode) {
      setSelection(null);
      return;
    }

    const handleSelectionEnd = () => {
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) return;
        const rawText = sel.toString().trim();
        if (!rawText || rawText.length < 2) return;

        const anchorEl =
          sel.anchorNode instanceof Element
            ? sel.anchorNode
            : sel.anchorNode?.parentElement ?? null;
        const textLayer = anchorEl?.closest('.pdf-text-layer') as HTMLElement | null;
        if (!textLayer) return;

        const pageAttr = textLayer.getAttribute('data-pdf-page');
        const pageNumber = pageAttr ? parseInt(pageAttr, 10) : null;
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;

        const pageText = textLayer.innerText || textLayer.textContent || rawText;
        const idx = pageText.toLowerCase().indexOf(rawText.slice(0, 24).toLowerCase());
        const context =
          idx >= 0
            ? pageText.slice(Math.max(0, idx - 320), Math.min(pageText.length, idx + rawText.length + 320))
            : pageText.slice(0, 900);

        setSelection({
          text: rawText.slice(0, 600),
          context,
          pageNumber,
          rect: {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          },
        });
        setDefineExpanded(false);
        setDefinition(null);
        setDefineError(null);
        setDefineNeedsKey(false);
      }, 25);
    };

    const handlePointerDownOutside = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        setSelection(null);
      }
    };

    document.addEventListener('mouseup', handleSelectionEnd);
    document.addEventListener('touchend', handleSelectionEnd);
    document.addEventListener('mousedown', handlePointerDownOutside);

    return () => {
      document.removeEventListener('mouseup', handleSelectionEnd);
      document.removeEventListener('touchend', handleSelectionEnd);
      document.removeEventListener('mousedown', handlePointerDownOutside);
    };
  }, [selectMode]);

  // Summarize currently visible left & right PDF pages (BYOK fallback or secure /api/gemini proxy)
  const runSummary = useCallback(
    async (force = false) => {
      setDrawerOpen(true);
      setSummaryError(null);
      setSummaryNeedsKey(false);

      if (!force && summaryCache.has(spreadKey)) {
        return;
      }

      setSummaryLoading(true);
      try {
        const [leftText, rightText] = await Promise.all([
          leftPdfPage ? readCachedPageText(leftPdfPage) : Promise.resolve(''),
          rightPdfPage ? readCachedPageText(rightPdfPage) : Promise.resolve(''),
        ]);

        const result = await summarizeSpread({
          bookTitle: book.title,
          spreadLabel,
          leftPage: leftPdfPage ? { number: leftPdfPage, text: leftText } : null,
          rightPage: rightPdfPage ? { number: rightPdfPage, text: rightText } : null,
          settings: geminiSettings,
        });

        setSummaryCache((prev) => {
          const next = new Map(prev);
          next.set(spreadKey, result);
          return next;
        });
        bookAudio.playLookup();
      } catch (err) {
        if (err instanceof MissingApiKeyError) {
          setSummaryNeedsKey(true);
          setSummaryError(err.message);
        } else {
          setSummaryError(err instanceof Error ? err.message : 'Unable to summarize this spread.');
        }
      } finally {
        setSummaryLoading(false);
      }
    },
    [
      book.title,
      geminiSettings,
      leftPdfPage,
      readCachedPageText,
      rightPdfPage,
      spreadKey,
      spreadLabel,
      summaryCache,
    ]
  );

  const handleAskQuestion = useCallback(
    async (question: string) => {
      setAnswerLoading(true);
      setAnswer({ question, text: '' });
      try {
        const [leftText, rightText] = await Promise.all([
          leftPdfPage ? readCachedPageText(leftPdfPage) : Promise.resolve(''),
          rightPdfPage ? readCachedPageText(rightPdfPage) : Promise.resolve(''),
        ]);
        const combined = [
          leftPdfPage ? `[Page ${leftPdfPage}]\n${leftText}` : '',
          rightPdfPage ? `[Page ${rightPdfPage}]\n${rightText}` : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        const reply = await askAboutSpread({
          question,
          bookTitle: book.title,
          spreadLabel,
          combinedText: combined,
          settings: geminiSettings,
        });
        setAnswer({ question, text: reply });
      } catch (err) {
        setAnswer({
          question,
          text: err instanceof Error ? err.message : 'Could not answer that right now.',
        });
      } finally {
        setAnswerLoading(false);
      }
    },
    [book.title, geminiSettings, leftPdfPage, readCachedPageText, rightPdfPage, spreadLabel]
  );

  const handleDefineSelection = useCallback(async () => {
    if (!selection) return;
    setDefineExpanded(true);
    setDefineError(null);
    setDefineNeedsKey(false);

    setDefineLoading(true);
    bookAudio.playLookup();
    try {
      let fullContext = selection.context;
      if (selection.pageNumber) {
        const cached = await readCachedPageText(selection.pageNumber);
        if (cached) {
          fullContext = cached.slice(0, 2200);
        }
      }
      const res = await defineSelection({
        selection: selection.text,
        context: fullContext,
        bookTitle: book.title,
        pageNumber: selection.pageNumber,
        settings: geminiSettings,
      });
      setDefinition(res);
    } catch (err) {
      if (err instanceof MissingApiKeyError) {
        setDefineNeedsKey(true);
        setDefineError(err.message);
      } else {
        setDefineError(err instanceof Error ? err.message : 'Failed to look up meaning.');
      }
    } finally {
      setDefineLoading(false);
    }
  }, [book.title, geminiSettings, readCachedPageText, selection]);

  const canGoPrev = currentFlipIdx > 0;
  const canGoNext = isPortrait
    ? currentFlipIdx + 1 < slots.length
    : currentFlipIdx + 2 < slots.length;
  const maxIndex = isPortrait ? Math.max(1, slots.length - 1) : Math.max(1, slots.length - 2);
  const progressRatio = Math.min(1, currentFlipIdx / maxIndex);

  const handleEdgeClick = useCallback(
    (side: 'left' | 'right') => {
      if (side === 'left') flipPrev();
      else flipNext();
    },
    [flipNext, flipPrev]
  );

  return (
    <motion.div
      className="reader-backdrop"
      data-theme={theme}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.28 }}
      style={{ background: 'var(--reader-bg)' }}
    >
      {/* Top Frosted Reader Chrome */}
      <header className="reader-topbar">
        <div className="reader-topbar-left">
          <button
            type="button"
            className="reader-chrome-btn"
            onClick={onClose}
            aria-label="Return to bookshelf"
          >
            <ArrowLeft size={14} />
            <span className="hide-xs">Library</span>
          </button>

          <div className="reader-title-block">
            <div className="reader-book-title">{book.title}</div>
            <div className="reader-page-subtitle">
              {spreadLabel} of {pdfDoc.numPages}
            </div>
          </div>
        </div>

        {/* Center: Paper / Sepia / Night Switcher */}
        <div className="theme-segment" role="group" aria-label="Paper reading theme">
          {THEME_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`theme-swatch-btn ${theme === opt.id ? 'active' : ''}`}
              onClick={() => onChangeTheme(opt.id)}
              aria-label={`${opt.label} theme`}
            >
              <span className="swatch-dot" style={{ background: opt.dot }} />
              <span className="hide-sm">{opt.label}</span>
            </button>
          ))}
        </div>

        {/* Right: AI Tools & Audio */}
        <div className="reader-topbar-right">
          <button
            type="button"
            className={`reader-chrome-btn ${selectMode ? 'active' : ''}`}
            onClick={() => {
              setSelectMode((v) => !v);
              setSelection(null);
            }}
            title={
              selectMode
                ? 'Highlight mode: select text to define, swipe/edges/arrows to flip'
                : 'Page Curl mode: drag page corner to curl & turn'
            }
          >
            {selectMode ? <Highlighter size={13.5} /> : <Hand size={13.5} />}
            <span className="hide-sm">{selectMode ? 'Highlight' : 'Curl'}</span>
          </button>

          <button
            type="button"
            className="reader-chrome-btn accent"
            onClick={() => void runSummary(false)}
          >
            <Sparkles size={13.5} />
            <span className="hide-xs">Summarize Page</span>
            <span className="show-xs-only">AI</span>
          </button>

          <button
            type="button"
            className="reader-chrome-btn icon-only hide-xs"
            onClick={onToggleMute}
            title={muted ? 'Unmute page turn sounds' : 'Mute sounds'}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          >
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>

          <button
            type="button"
            className="reader-chrome-btn icon-only hide-xs"
            onClick={onOpenSettings}
            title="Gemini AI Settings"
            aria-label="Gemini AI Settings"
          >
            <Settings2 size={15} />
          </button>
        </div>
      </header>

      {/* Main Spread / Single-Page Viewport (swipe-friendly, no unwanted scroll) */}
      <main
        className="reader-stage"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <button
          type="button"
          className="page-turn-side-btn prev"
          onClick={flipPrev}
          disabled={!canGoPrev}
          aria-label="Previous page"
        >
          <ChevronLeft size={22} />
        </button>

        <motion.div
          className={`book-spread-casing ${isPortrait ? 'portrait' : ''}`}
          initial={{ scale: 0.985, opacity: 0.92 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
        >
          {!isPortrait && <div className="book-spread-stack-left" aria-hidden="true" />}
          <div className="book-spread-stack-right" aria-hidden="true" />

          <HTMLFlipBook
            key={`${book.id}-${isPortrait ? 'p' : 'l'}-${pageSize.width}x${pageSize.height}`}
            ref={flipBookRef}
            width={pageSize.width}
            height={pageSize.height}
            size="fixed"
            minWidth={240}
            maxWidth={720}
            minHeight={320}
            maxHeight={960}
            drawShadow={true}
            maxShadowOpacity={0.48}
            flippingTime={isPortrait ? 560 : 740}
            showCover={false}
            usePortrait={isPortrait}
            mobileScrollSupport={false}
            clickEventForward={true}
            useMouseEvents={true}
            showPageCorners={true}
            disableFlipByClick={true}
            startPage={initialFlipIndex}
            onFlip={handleFlip}
            style={{ margin: '0 auto' }}
          >
            {slots.map((slot, idx) => {
              const side: 'left' | 'right' = isPortrait
                ? 'right'
                : idx % 2 === 0
                  ? 'left'
                  : 'right';

              if (slot.kind === 'endpaper') {
                return (
                  <EndpaperPage
                    key={`endpaper-${slot.variant}-${idx}`}
                    title={book.title}
                    author={book.author}
                    pageCount={pdfDoc.numPages}
                    variant={slot.variant}
                    side={side}
                  />
                );
              }

              // Strict sliding render window to prevent iOS Safari memory crashes on 400+ page PDFs:
              // - Mobile portrait: strictly page-1, page, page+1
              // - Desktop/iPad spread: strictly left-1 through right+1 (facing pages + 1 adjacent)
              const shouldRender = isPortrait
                ? idx >= currentFlipIdx - 1 && idx <= currentFlipIdx + 1
                : idx >= currentFlipIdx - 1 && idx <= currentFlipIdx + 2;

              return (
                <PdfFlipPage
                  key={`pdf-page-${slot.pageNumber}`}
                  pdfDoc={pdfDoc}
                  pageNumber={slot.pageNumber}
                  width={pageSize.width}
                  height={pageSize.height}
                  side={side}
                  shouldRender={shouldRender}
                  selectable={selectMode}
                  onFlipEdgeClick={handleEdgeClick}
                />
              );
            })}
          </HTMLFlipBook>
        </motion.div>

        <button
          type="button"
          className="page-turn-side-btn next"
          onClick={flipNext}
          disabled={!canGoNext}
          aria-label="Next page"
        >
          <ChevronRight size={22} />
        </button>
      </main>

      {/* Bottom Progress Bar + Large Mobile Tap Navigation */}
      <footer className="reader-bottom-bar">
        <button
          type="button"
          className="mobile-nav-pill"
          onClick={flipPrev}
          disabled={!canGoPrev}
          aria-label="Previous page"
        >
          <ChevronLeft size={18} />
        </button>

        <span className="reader-bottom-label">{spreadLabel}</span>

        <div className="reader-progress-track">
          <div
            className="reader-progress-fill"
            style={{ width: `${Math.max(4, Math.round(progressRatio * 100))}%` }}
          />
        </div>

        <span className="reader-bottom-hint hide-sm">
          {selectMode
            ? 'Select text to define · ← / → to flip'
            : 'Drag corner to curl · ← / → to flip'}
        </span>

        <button
          type="button"
          className="mobile-nav-pill"
          onClick={flipNext}
          disabled={!canGoNext}
          aria-label="Next page"
        >
          <ChevronRight size={18} />
        </button>
      </footer>

      <SummaryDrawer
        open={drawerOpen}
        spreadLabel={spreadLabel}
        loading={summaryLoading}
        error={summaryError}
        needsApiKey={summaryNeedsKey}
        summary={currentSummary}
        answer={answer}
        answerLoading={answerLoading}
        onClose={() => setDrawerOpen(false)}
        onRegenerate={() => void runSummary(true)}
        onAskQuestion={(q) => void handleAskQuestion(q)}
        onOpenSettings={onOpenSettings}
      />

      <DefinePopover
        selection={selection}
        expanded={defineExpanded}
        loading={defineLoading}
        error={defineError}
        needsApiKey={defineNeedsKey}
        definition={definition}
        onDefine={() => void handleDefineSelection()}
        onDismiss={() => {
          setSelection(null);
          setDefineExpanded(false);
          window.getSelection()?.removeAllRanges();
        }}
        onOpenSettings={onOpenSettings}
      />
    </motion.div>
  );
};
