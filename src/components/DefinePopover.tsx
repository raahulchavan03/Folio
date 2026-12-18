import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BookMarked, Check, Copy, KeyRound, Sparkles, X } from 'lucide-react';
import type { DefinitionResult, SelectionState } from '../types';

interface DefinePopoverProps {
  selection: SelectionState | null;
  expanded: boolean;
  loading: boolean;
  error: string | null;
  needsApiKey: boolean;
  definition: DefinitionResult | null;
  onDefine: () => void;
  onDismiss: () => void;
  onOpenSettings: () => void;
}

export const DefinePopover: React.FC<DefinePopoverProps> = ({
  selection,
  expanded,
  loading,
  error,
  needsApiKey,
  definition,
  onDefine,
  onDismiss,
  onOpenSettings,
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [selection?.text]);

  // Smart clamped positioning so popover always remains fully visible in viewport
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  const popoverWidth = expanded ? Math.min(340, vw - 24) : 186;
  const estimatedHeight = expanded ? 280 : 44;

  const centerX = selection ? selection.rect.left + selection.rect.width / 2 : vw / 2;
  const left = Math.max(12, Math.min(vw - popoverWidth - 12, centerX - popoverWidth / 2));

  const spaceAbove = selection ? selection.rect.top : 0;
  const placeBelow = spaceAbove < estimatedHeight + 24;
  const top = selection
    ? placeBelow
      ? Math.min(vh - estimatedHeight - 12, selection.rect.top + selection.rect.height + 10)
      : Math.max(12, selection.rect.top - estimatedHeight - 10)
    : 0;

  const handleCopy = () => {
    if (!selection) return;
    void navigator.clipboard.writeText(selection.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <AnimatePresence>
      {selection && (
      <motion.div
        key="define-popover"
        initial={{ opacity: 0, scale: 0.92, y: placeBelow ? -6 : 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92 }}
        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          left,
          top,
          width: popoverWidth,
          zIndex: 110,
          borderRadius: expanded ? 16 : 999,
          background: 'var(--drawer-bg)',
          color: 'var(--chrome-text)',
          border: '1px solid var(--chrome-border)',
          boxShadow: '0 16px 44px rgba(0, 0, 0, 0.32), 0 2px 8px rgba(0, 0, 0, 0.14)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          overflow: 'hidden',
        }}
      >
        {!expanded ? (
          /* Compact Apple Books Highlight Quick-Action Bar */
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              padding: 4,
              height: 40,
            }}
          >
            <button
              type="button"
              onClick={onDefine}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                height: 32,
                padding: '0 12px',
                borderRadius: 999,
                border: 'none',
                background: 'linear-gradient(180deg, #9f6a34 0%, #7f4f22 100%)',
                color: '#fff8ee',
                fontSize: 12.5,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              <Sparkles size={12.5} />
              <span>Define</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              title="Copy selected text"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                height: 32,
                padding: '0 10px',
                borderRadius: 999,
                border: 'none',
                background: 'transparent',
                color: 'var(--chrome-text)',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              {copied ? <Check size={12.5} /> : <Copy size={12.5} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        ) : (
          /* Expanded Contextual Meaning Card */
          <div style={{ padding: '14px 16px 16px', maxHeight: 340, overflowY: 'auto' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <BookMarked size={14} style={{ color: '#a36b32', flexShrink: 0 }} />
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    letterSpacing: '0.09em',
                    textTransform: 'uppercase',
                    color: 'var(--chrome-muted)',
                  }}
                >
                  Look Up {selection.pageNumber ? `· Page ${selection.pageNumber}` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Close definition"
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 999,
                  border: 'none',
                  background: 'rgba(128, 100, 72, 0.12)',
                  color: 'var(--chrome-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={12} />
              </button>
            </div>

            <div
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: selection.text.length > 48 ? 15 : 19,
                fontWeight: 500,
                lineHeight: 1.28,
                marginBottom: definition?.partOfSpeech ? 3 : 10,
              }}
            >
              {definition?.term || selection.text}
            </div>

            {definition?.partOfSpeech && (
              <div
                style={{
                  fontSize: 11.5,
                  fontStyle: 'italic',
                  color: '#a36b32',
                  marginBottom: 10,
                }}
              >
                {definition.partOfSpeech}
              </div>
            )}

            {needsApiKey && !loading && (
              <div style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                <p style={{ margin: '0 0 10px', color: 'var(--chrome-muted)' }}>
                  Connect your Gemini API key to look up words and passages in context.
                </p>
                <button
                  type="button"
                  className="reader-chrome-btn accent"
                  onClick={onOpenSettings}
                  style={{ height: 30, fontSize: 12 }}
                >
                  <KeyRound size={12} />
                  <span>Add API Key</span>
                </button>
              </div>
            )}

            {loading && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                <div className="shimmer-line" style={{ width: '94%' }} />
                <div className="shimmer-line" style={{ width: '80%' }} />
                <div className="shimmer-line" style={{ width: '64%' }} />
              </div>
            )}

            {!loading && error && !needsApiKey && (
              <div style={{ fontSize: 12.5, color: '#b43e2d', lineHeight: 1.45 }}>
                {error}
              </div>
            )}

            {!loading && definition && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 13, lineHeight: 1.52 }}>
                  {definition.definition}
                </div>

                {definition.contextualMeaning && (
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 9,
                      background: 'rgba(184, 132, 70, 0.1)',
                      borderLeft: '2.5px solid #a36b32',
                      fontSize: 12.5,
                      lineHeight: 1.48,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                        color: '#a36b32',
                        marginBottom: 2,
                      }}
                    >
                      In this passage
                    </div>
                    {definition.contextualMeaning}
                  </div>
                )}

                {definition.example && (
                  <div
                    style={{
                      fontSize: 12,
                      fontStyle: 'italic',
                      color: 'var(--chrome-muted)',
                      lineHeight: 1.45,
                    }}
                  >
                    “{definition.example}”
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </motion.div>
      )}
    </AnimatePresence>
  );
};
