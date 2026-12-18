import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Eye, EyeOff, KeyRound, Sparkles, X } from 'lucide-react';
import type { GeminiSettings } from '../types';
import { DEFAULT_GEMINI_MODEL } from '../lib/gemini';

interface AiSettingsModalProps {
  open: boolean;
  settings: GeminiSettings;
  onSave: (next: GeminiSettings) => void;
  onClose: () => void;
}

const MODELS = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Recommended · fast)' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Deeper nuance)' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
];

export const AiSettingsModal: React.FC<AiSettingsModalProps> = ({
  open,
  settings,
  onSave,
  onClose,
}) => {
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [model, setModel] = useState(settings.model || DEFAULT_GEMINI_MODEL);
  const [showKey, setShowKey] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (open) {
      setApiKey(settings.apiKey);
      setModel(settings.model || DEFAULT_GEMINI_MODEL);
      setSavedNotice(false);
    }
  }, [open, settings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({ apiKey: apiKey.trim(), model: model.trim() || DEFAULT_GEMINI_MODEL });
    setSavedNotice(true);
    setTimeout(() => {
      onClose();
    }, 520);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 140,
            background: 'rgba(20, 14, 9, 0.54)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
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
              maxWidth: 440,
              borderRadius: 18,
              background: '#f7f1e7',
              color: '#2c2016',
              border: '1px solid rgba(112, 76, 44, 0.2)',
              boxShadow: '0 30px 80px rgba(0, 0, 0, 0.36)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '18px 22px 14px',
                borderBottom: '1px solid rgba(112, 76, 44, 0.12)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 8,
                    background: 'rgba(159, 106, 52, 0.14)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#915c26',
                  }}
                >
                  <Sparkles size={15} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>
                    Gemini AI Reading Tools
                  </h2>
                  <p style={{ margin: 0, fontSize: 12, color: '#755c44' }}>
                    Stored locally in your browser
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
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

            <form onSubmit={handleSubmit} style={{ padding: '18px 22px 22px' }}>
              <label
                htmlFor="gemini-key-input"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: '#45301f',
                  marginBottom: 7,
                }}
              >
                <KeyRound size={13} />
                Gemini API Key
              </label>

              <div style={{ position: 'relative', marginBottom: 8 }}>
                <input
                  id="gemini-key-input"
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="AIza..."
                  autoComplete="off"
                  style={{
                    width: '100%',
                    height: 40,
                    padding: '0 40px 0 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(112, 76, 44, 0.25)',
                    background: '#fffcf7',
                    fontSize: 13.5,
                    color: '#2c2016',
                    outline: 'none',
                    fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 28,
                    height: 28,
                    borderRadius: 6,
                    border: 'none',
                    background: 'transparent',
                    color: '#765e48',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>

              <p style={{ margin: '0 0 16px', fontSize: 11.5, color: '#78614c', lineHeight: 1.45 }}>
                <strong>Optional fallback (BYOK):</strong> By default, Folio routes AI requests through its secure server proxy (<code>/api/gemini</code>). Leave this blank to use the built-in proxy, or enter your own Gemini key to keep requests in your browser.
              </p>

              <label
                htmlFor="gemini-model-select"
                style={{
                  display: 'block',
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: '#45301f',
                  marginBottom: 7,
                }}
              >
                Model
              </label>

              <select
                id="gemini-model-select"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                style={{
                  width: '100%',
                  height: 38,
                  padding: '0 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(112, 76, 44, 0.25)',
                  background: '#fffcf7',
                  fontSize: 13,
                  color: '#2c2016',
                  outline: 'none',
                  marginBottom: 20,
                }}
              >
                {MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="pill-btn" onClick={onClose}>
                  Cancel
                </button>
                <button type="submit" className="pill-btn primary">
                  {savedNotice ? (
                    <>
                      <Check size={14} />
                      <span>Saved</span>
                    </>
                  ) : (
                    <span>Save Settings</span>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
