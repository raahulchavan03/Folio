import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, BookOpen } from 'lucide-react';
import type { BookMeta, ShelfRect } from '../types';

export type OpeningPhase = 'lifting' | 'centered' | 'opening' | 'closing';

interface BookOpeningStageProps {
  book: BookMeta;
  originRect: ShelfRect;
  phase: OpeningPhase;
  targetPageSize: { width: number; height: number };
  isPortrait: boolean;
  onReachedCenter: () => void;
  onTapCoverToOpen: () => void;
  onOpenAnimationComplete: () => void;
  onCloseToShelf: () => void;
  onCloseAnimationComplete: () => void;
}

export const BookOpeningStage: React.FC<BookOpeningStageProps> = ({
  book,
  originRect,
  phase,
  targetPageSize,
  isPortrait,
  onReachedCenter,
  onTapCoverToOpen,
  onOpenAnimationComplete,
  onCloseToShelf,
  onCloseAnimationComplete,
}) => {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [viewport, setViewport] = useState({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  });

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Keyboard Escape returns centered book back to the shelf
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase === 'centered') {
        onCloseToShelf();
      } else if ((e.key === 'Enter' || e.key === ' ') && phase === 'centered') {
        e.preventDefault();
        onTapCoverToOpen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, onCloseToShelf, onTapCoverToOpen]);

  // Centered cover geometry matching the reader's right-hand page size cleanly
  const heroHeight = Math.min(targetPageSize.height, Math.min(viewport.h * 0.68, 560));
  const heroWidth = Math.round(heroHeight * book.aspectRatio);

  const centeredLeft = (viewport.w - heroWidth) / 2;
  const centeredTop = (viewport.h - heroHeight) / 2 - 12;

  // On spread mode (iPad/desktop), shift right so the spine lands at viewport center.
  // On portrait single-page mode (iPhone), keep the opening cover centered!
  const openingLeft = isPortrait ? (viewport.w - targetPageSize.width) / 2 : viewport.w / 2;
  const openingTop = (viewport.h - targetPageSize.height) / 2 + 12;
  const openingWidth = targetPageSize.width;
  const openingHeight = targetPageSize.height;

  const isClosing = phase === 'closing';
  const isOpening = phase === 'opening';
  const isCentered = phase === 'centered';

  const targetBox = isClosing
    ? {
        left: originRect.left,
        top: originRect.top,
        width: originRect.width,
        height: originRect.height,
      }
    : isOpening
      ? {
          left: openingLeft,
          top: openingTop,
          width: openingWidth,
          height: openingHeight,
        }
      : {
          left: centeredLeft,
          top: centeredTop,
          width: heroWidth,
          height: heroHeight,
        };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isCentered) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -ny * 10, ry: nx * 13 });
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: isClosing ? 0 : 1 }}
      transition={{ duration: isClosing ? 0.42 : 0.32, ease: 'easeOut' }}
      onClick={() => {
        if (isCentered) onCloseToShelf();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 55,
        background:
          'radial-gradient(ellipse 80% 75% at 50% 45%, rgba(44, 30, 18, 0.36) 0%, rgba(16, 10, 6, 0.72) 100%)',
        perspective: 1800,
        overflow: 'hidden',
      }}
    >
      {/* Top return pill while hovering centered */}
      {isCentered && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28 }}
          style={{
            position: 'fixed',
            top: 20,
            left: 24,
            zIndex: 65,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onCloseToShelf}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              height: 36,
              padding: '0 14px',
              borderRadius: 999,
              border: '1px solid rgba(255, 240, 218, 0.22)',
              background: 'rgba(28, 20, 14, 0.62)',
              backdropFilter: 'blur(14px)',
              color: '#f7eee2',
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            <ArrowLeft size={15} />
            <span>Shelf</span>
          </button>
        </motion.div>
      )}

      {/* Floating 3D Book Actor */}
      <motion.div
        initial={
          isClosing
            ? {
                left: centeredLeft,
                top: centeredTop,
                width: heroWidth,
                height: heroHeight,
              }
            : {
                left: originRect.left,
                top: originRect.top,
                width: originRect.width,
                height: originRect.height,
              }
        }
        animate={targetBox}
        transition={{
          duration: isClosing ? 0.62 : isOpening ? 0.72 : 0.58,
          ease: [0.22, 1, 0.36, 1],
          delay: isClosing ? 0.12 : 0,
        }}
        onAnimationComplete={() => {
          if (phase === 'lifting') {
            onReachedCenter();
          } else if (phase === 'closing') {
            onCloseAnimationComplete();
          }
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (isCentered) {
            setTilt({ rx: 0, ry: 0 });
            onTapCoverToOpen();
          }
        }}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setTilt({ rx: 0, ry: 0 })}
        style={{
          position: 'fixed',
          transformStyle: 'preserve-3d',
          cursor: isCentered ? 'pointer' : 'default',
          zIndex: 60,
        }}
      >
        <motion.div
          animate={{
            rotateX: isCentered ? tilt.rx : 0,
            rotateY: isCentered ? tilt.ry : 0,
          }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            transformStyle: 'preserve-3d',
          }}
        >
          {/* Ambient dropped shadow under floating book */}
          <div
            style={{
              position: 'absolute',
              inset: '4% 2% -5% 2%',
              borderRadius: 10,
              background: 'rgba(10, 6, 2, 0.58)',
              filter: isOpening ? 'blur(34px)' : 'blur(26px)',
              transform: isOpening
                ? 'translateX(-28%) scaleX(1.65) translateZ(-40px)'
                : 'translateY(14px) translateZ(-40px)',
              opacity: isClosing ? 0.25 : 0.9,
              transition: 'transform 0.65s ease, opacity 0.45s ease',
              pointerEvents: 'none',
            }}
          />

          {/* Underneath interior page block revealed as cover swings open */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '2px 6px 6px 2px',
              background: '#f5f0e6',
              boxShadow: 'inset 8px 0 18px rgba(42, 28, 16, 0.24), 4px 10px 28px rgba(0, 0, 0, 0.35)',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#75624e',
              transform: 'translateZ(-1px)',
            }}
          >
            <div className="matte-paper-grain" style={{ opacity: 0.24, mixBlendMode: 'multiply' }} />
            <div className="page-spine-shadow-right" />
            <div
              style={{
                textAlign: 'center',
                padding: 28,
                position: 'relative',
                zIndex: 6,
                opacity: isOpening ? 1 : 0.3,
                transition: 'opacity 0.3s ease',
              }}
            >
              <div
                style={{
                  fontFamily: 'var(--font-serif)',
                  fontSize: 18,
                  color: '#3c2e22',
                  marginBottom: 4,
                }}
              >
                {book.title}
              </div>
              <div style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.65 }}>
                {book.pageCount} pages
              </div>
            </div>
          </div>

          {/* Thick right-edge page stack */}
          <div
            style={{
              position: 'absolute',
              top: 4,
              bottom: 4,
              right: isOpening ? -4 : -9,
              width: isOpening ? 5 : 10,
              borderRadius: '0 3px 3px 0',
              background: 'repeating-linear-gradient(90deg, #f2eadc 0px, #d8cbb7 1px, #f7f1e7 2px)',
              boxShadow: 'inset 1px 0 2px rgba(40, 24, 10, 0.22)',
              opacity: isClosing ? 0.8 : 1,
              transition: 'all 0.5s ease',
              pointerEvents: 'none',
            }}
          />

          {/* Hinged Front Hardcover (swings open around left spine!) */}
          <motion.div
            initial={{ rotateY: isClosing ? -150 : 0 }}
            animate={{ rotateY: isOpening ? -178 : 0 }}
            transition={{
              duration: isOpening ? 0.88 : isClosing ? 0.44 : 0.45,
              ease: [0.22, 1, 0.36, 1],
            }}
            onAnimationComplete={() => {
              if (phase === 'opening') {
                onOpenAnimationComplete();
              }
            }}
            style={{
              position: 'absolute',
              inset: 0,
              transformOrigin: 'left center',
              transformStyle: 'preserve-3d',
              zIndex: 4,
            }}
          >
            {/* Front Face: Extracted PDF Page 1 Cover */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                borderRadius: '2px 7px 7px 2px',
                overflow: 'hidden',
                backgroundColor: book.spineHue || '#3a3028',
                boxShadow:
                  'inset 0 1px 0 rgba(255,255,255,0.22), 0 18px 48px rgba(0,0,0,0.42)',
              }}
            >
              <img
                src={book.coverDataUrl}
                alt={book.title}
                draggable={false}
                style={{
                  display: 'block',
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                }}
              />
              <div className="book-spine-overlay" />
            </div>

            {/* Inner Backface: Marbled Cream Endpaper */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
                borderRadius: '7px 2px 2px 7px',
                background:
                  'radial-gradient(ellipse at 35% 28%, rgba(184, 132, 70, 0.16), transparent 56%), radial-gradient(ellipse at 70% 80%, rgba(72, 92, 86, 0.12), transparent 60%), #f3ede1',
                boxShadow: 'inset -10px 0 22px rgba(42, 28, 14, 0.24)',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div className="matte-paper-grain" style={{ opacity: 0.25, mixBlendMode: 'multiply' }} />
              <div
                style={{
                  border: '1px solid rgba(124, 92, 58, 0.28)',
                  padding: '28px 24px',
                  maxWidth: '72%',
                  textAlign: 'center',
                  color: '#3a2c20',
                }}
              >
                <div style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.65, marginBottom: 10 }}>
                  Ex Libris
                </div>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: 19, lineHeight: 1.25 }}>
                  {book.title}
                </div>
                <div style={{ fontSize: 11.5, opacity: 0.72, marginTop: 8 }}>{book.author}</div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      </motion.div>

      {/* Bottom Glass Pill Prompt while centered */}
      {isCentered && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.34, delay: 0.08 }}
          style={{
            position: 'fixed',
            bottom: Math.max(24, (viewport.h - heroHeight) / 2 - 58),
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 66,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
          }}
          onClick={(e) => {
            e.stopPropagation();
            onTapCoverToOpen();
          }}
        >
          <button
            type="button"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              height: 40,
              padding: '0 20px',
              borderRadius: 999,
              border: '1px solid rgba(255, 240, 214, 0.32)',
              background: 'rgba(32, 22, 14, 0.76)',
              backdropFilter: 'blur(16px)',
              color: '#fbf3e7',
              fontSize: 13.5,
              fontWeight: 500,
              cursor: 'pointer',
              boxShadow: '0 10px 28px rgba(0, 0, 0, 0.36)',
              letterSpacing: '0.01em',
            }}
          >
            <BookOpen size={15} />
            <span>Tap cover to open</span>
          </button>
          <span style={{ fontSize: 11.5, color: 'rgba(248, 236, 216, 0.72)' }}>
            {book.title} · {book.pageCount} {book.pageCount === 1 ? 'page' : 'pages'}
          </span>
        </motion.div>
      )}
    </motion.div>
  );
};
