import React, { useState } from 'react';
import { KeyRound, ShieldCheck, X } from 'lucide-react';
import type { UserAiKeys } from '../types/book';

interface Props {
  keys: UserAiKeys;
  onSave: (keys: UserAiKeys) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<Props> = ({ keys, onSave, onClose }) => {
  const [draft, setDraft] = useState<UserAiKeys>(keys);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="editor-header-row" style={{ marginBottom: '0.75rem' }}>
          <div className="section-title" style={{ marginBottom: 0 }}>
            <KeyRound size={18} color="var(--crayon-clay)" />
            <span>Motores de IA (Opcional)</span>
          </div>
          <button type="button" className="btn btn-icon btn-soft" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            padding: '0.75rem 0.9rem',
            borderRadius: '12px',
            background: 'var(--crayon-green-soft)',
            border: '1px solid color-mix(in srgb, var(--crayon-green) 35%, var(--line))',
            fontSize: '0.8rem',
            marginBottom: '1rem',
            display: 'flex',
            gap: '0.55rem',
            alignItems: 'flex-start',
          }}
        >
          <ShieldCheck size={18} color="var(--crayon-green)" style={{ flex: 'none', marginTop: '2px' }} />
          <div>
            <strong>Modo gratuito integrado activo:</strong> Crayon ya funciona de inmediato usando los motores configurados en MYOOZ InC (Gemini, Pollinations FLUX y Whisper en el navegador). Solo rellena abajo si deseas usar tus propias claves gratuitas privadas (se guardan únicamente en tu navegador).
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', marginBottom: '1.1rem' }}>
          <div className="field">
            <label>Groq API Key (gratis · Whisper ultrarrápido + Llama 3.3)</label>
            <input
              type="password"
              className="input"
              placeholder="gsk_..."
              value={draft.groq}
              onChange={(e) => setDraft({ ...draft, groq: e.target.value })}
            />
          </div>

          <div className="field">
            <label>Google AI Studio / Gemini API Key (gratis · texto y audio nativo)</label>
            <input
              type="password"
              className="input"
              placeholder="AIza... o AQ...."
              value={draft.gemini}
              onChange={(e) => setDraft({ ...draft, gemini: e.target.value })}
            />
          </div>

          <div className="field">
            <label>Hugging Face Token (gratis · FLUX.1-schnell)</label>
            <input
              type="password"
              className="input"
              placeholder="hf_..."
              value={draft.hf}
              onChange={(e) => setDraft({ ...draft, hf: e.target.value })}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
          >
            Guardar claves locales
          </button>
        </div>
      </div>
    </div>
  );
};
