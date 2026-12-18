import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Copy,
  KeyRound,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { SummaryResult } from '../types';

interface SummaryDrawerProps {
  open: boolean;
  spreadLabel: string;
  loading: boolean;
  error: string | null;
  needsApiKey: boolean;
  summary: SummaryResult | null;
  answer: { question: string; text: string } | null;
  answerLoading: boolean;
  onClose: () => void;
  onRegenerate: () => void;
  onAskQuestion: (question: string) => void;
  onOpenSettings: () => void;
}

export const SummaryDrawer: React.FC<SummaryDrawerProps> = ({
  open,
  spreadLabel,
  loading,
  error,
  needsApiKey,
  summary,
  answer,
  answerLoading,
  onClose,
  onRegenerate,
  onAskQuestion,
  onOpenSettings,
}) => {
  const [question, setQuestion] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!summary) return;
    const text = [
      `${summary.headline} (${summary.spreadLabel})`,
      '',
      summary.summary,
      '',
      ...summary.keyPoints.map((p) => `• ${p}`),
    ].join('\n');
    void navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleAsk = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || answerLoading) return;
    onAskQuestion(trimmed);
    setQuestion('');
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ x: '100%', opacity: 0.4 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: '100%', opacity: 0.4 }}
          transition={{ type: 'spring', stiffness: 360, damping: 36 }}
          aria-label="Page summary drawer"
          style={{
            position: 'fixed',
            top: 'calc(55px + env(safe-area-inset-top))',
            right: 0,
            bottom: 0,
            width: 'min(400px, 94vw)',
            paddingBottom: 'env(safe-area-inset-bottom)',
            zIndex: 85,
            background: 'var(--drawer-bg)',
            color: 'var(--chrome-text)',
            borderLeft: '1px solid var(--chrome-border)',
            boxShadow: '-16px 0 48px rgba(0, 0, 0, 0.24)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Drawer Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 18px 13px',
              borderBottom: '1px solid var(--chrome-border)',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  background: 'rgba(184, 132, 70, 0.16)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#a36b32',
                }}
              >
                <Sparkles size={14} />
              </div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>Spread Summary</div>
                <div style={{ fontSize: 11.5, color: 'var(--chrome-muted)' }}>
                  {spreadLabel}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {summary && !loading && (
                <>
                  <button
                    type="button"
                    className="reader-chrome-btn icon-only"
                    style={{ width: 30, height: 30 }}
                    onClick={handleCopy}
                    title="Copy summary"
                  >
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                  <button
                    type="button"
                    className="reader-chrome-btn icon-only"
                    style={{ width: 30, height: 30 }}
                    onClick={onRegenerate}
                    title="Regenerate summary"
                  >
                    <RefreshCw size={13} />
                  </button>
                </>
              )}
              <button
                type="button"
                className="reader-chrome-btn icon-only"
                style={{ width: 30, height: 30 }}
                onClick={onClose}
                aria-label="Close summary drawer"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {/* Drawer Body */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '18px 20px' }}>
            {needsApiKey && !loading && (
              <div
                style={{
                  borderRadius: 14,
                  padding: '20px 18px',
                  border: '1px solid var(--chrome-border)',
                  background: 'rgba(184, 132, 70, 0.08)',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 999,
                    margin: '0 auto 12px',
                    background: 'rgba(184, 132, 70, 0.16)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#a36b32',
                  }}
                >
                  <KeyRound size={18} />
                </div>
                <h3
                  style={{
                    margin: '0 0 6px',
                    fontFamily: 'var(--font-serif)',
                    fontSize: 19,
                    fontWeight: 500,
                  }}
                >
                  Connect Gemini API
                </h3>
                <p
                  style={{
                    margin: '0 0 16px',
                    fontSize: 12.5,
                    color: 'var(--chrome-muted)',
                    lineHeight: 1.5,
                  }}
                >
                  Add your Gemini API key to summarize visible spreads and look up highlighted passages in context.
                </p>
                <button
                  type="button"
                  className="reader-chrome-btn accent"
                  onClick={onOpenSettings}
                  style={{ margin: '0 auto' }}
                >
                  <KeyRound size={13} />
                  <span>Add API Key</span>
                </button>
              </div>
            )}

            {loading && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ fontSize: 12, color: 'var(--chrome-muted)', display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Sparkles size={13} style={{ color: '#a36b32' }} />
                  <span>Reading {spreadLabel.toLowerCase()}…</span>
                </div>
                <div className="shimmer-line" style={{ width: '78%', height: 18 }} />
                <div className="shimmer-line" style={{ width: '100%' }} />
                <div className="shimmer-line" style={{ width: '95%' }} />
                <div className="shimmer-line" style={{ width: '82%' }} />
                <div style={{ height: 10 }} />
                <div className="shimmer-line" style={{ width: '44%', height: 12 }} />
                <div className="shimmer-line" style={{ width: '92%' }} />
                <div className="shimmer-line" style={{ width: '88%' }} />
                <div className="shimmer-line" style={{ width: '76%' }} />
              </div>
            )}

            {!loading && error && !needsApiKey && (
              <div
                style={{
                  borderRadius: 12,
                  padding: '14px 16px',
                  background: 'rgba(182, 58, 42, 0.1)',
                  border: '1px solid rgba(182, 58, 42, 0.25)',
                  fontSize: 12.5,
                  lineHeight: 1.5,
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 4 }}>Couldn’t summarize</div>
                <div style={{ opacity: 0.85 }}>{error}</div>
                <button
                  type="button"
                  className="reader-chrome-btn"
                  onClick={onRegenerate}
                  style={{ marginTop: 12 }}
                >
                  <RefreshCw size={12} />
                  <span>Try again</span>
                </button>
              </div>
            )}

            {!loading && summary && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div>
                  <div
                    style={{
                      fontSize: 10.5,
                      letterSpacing: '0.1em',
                      textTransform: 'uppercase',
                      color: '#a36b32',
                      fontWeight: 600,
                      marginBottom: 6,
                    }}
                  >
                    {summary.spreadLabel}
                  </div>
                  <h3
                    style={{
                      margin: 0,
                      fontFamily: 'var(--font-serif)',
                      fontSize: 22,
                      fontWeight: 500,
                      lineHeight: 1.24,
                    }}
                  >
                    {summary.headline}
                  </h3>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-serif)',
                    fontSize: 15,
                    lineHeight: 1.62,
                    opacity: 0.92,
                  }}
                >
                  {summary.summary}
                </p>

                {summary.keyPoints.length > 0 && (
                  <div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        letterSpacing: '0.08em',
                        textTransform: 'uppercase',
                        color: 'var(--chrome-muted)',
                        marginBottom: 10,
                      }}
                    >
                      Key Takeaways
                    </div>
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: 0,
                        listStyle: 'none',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 9,
                      }}
                    >
                      {summary.keyPoints.map((pt, idx) => (
                        <li
                          key={idx}
                          style={{
                            display: 'flex',
                            gap: 10,
                            fontSize: 13.5,
                            lineHeight: 1.5,
                          }}
                        >
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 999,
                              background: '#a87036',
                              marginTop: 7,
                              flexShrink: 0,
                            }}
                          />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {summary.notableTerms.length > 0 && (
                  <div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        letterSpacing: '0.08em',
                        textTransform: 'uppercase',
                        color: 'var(--chrome-muted)',
                        marginBottom: 9,
                      }}
                    >
                      Notable Concepts
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {summary.notableTerms.map((item, idx) => (
                        <div
                          key={idx}
                          style={{
                            padding: '9px 12px',
                            borderRadius: 10,
                            border: '1px solid var(--chrome-border)',
                            background: 'rgba(184, 132, 70, 0.06)',
                          }}
                        >
                          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{item.term}</div>
                          <div
                            style={{
                              fontSize: 12,
                              color: 'var(--chrome-muted)',
                              marginTop: 2,
                              lineHeight: 1.45,
                            }}
                          >
                            {item.meaning}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Follow-up Q&A response */}
                {(answer || answerLoading) && (
                  <div
                    style={{
                      paddingTop: 14,
                      borderTop: '1px solid var(--chrome-border)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        letterSpacing: '0.08em',
                        textTransform: 'uppercase',
                        color: 'var(--chrome-muted)',
                        marginBottom: 6,
                      }}
                    >
                      Follow-up
                    </div>
                    {answer && (
                      <div
                        style={{
                          fontSize: 12,
                          fontStyle: 'italic',
                          color: 'var(--chrome-muted)',
                          marginBottom: 6,
                        }}
                      >
                        “{answer.question}”
                      </div>
                    )}
                    {answerLoading ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                        <div className="shimmer-line" style={{ width: '92%' }} />
                        <div className="shimmer-line" style={{ width: '76%' }} />
                      </div>
                    ) : (
                      answer && (
                        <div style={{ fontSize: 13.5, lineHeight: 1.56 }}>
                          {answer.text}
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Ask follow-up input */}
          {summary && !needsApiKey && (
            <form
              onSubmit={handleAsk}
              style={{
                padding: '12px 16px 16px',
                borderTop: '1px solid var(--chrome-border)',
                display: 'flex',
                gap: 8,
                flexShrink: 0,
              }}
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask about these pages…"
                style={{
                  flex: 1,
                  height: 36,
                  padding: '0 12px',
                  borderRadius: 999,
                  border: '1px solid var(--chrome-border)',
                  background: 'rgba(128, 100, 72, 0.08)',
                  color: 'var(--chrome-text)',
                  fontSize: 12.5,
                  outline: 'none',
                }}
              />
              <button
                type="submit"
                className="reader-chrome-btn accent icon-only"
                style={{ width: 36, height: 36 }}
                disabled={!question.trim() || answerLoading}
                aria-label="Send question"
              >
                <Send size={14} />
              </button>
            </form>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
