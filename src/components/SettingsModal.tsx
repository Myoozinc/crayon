import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { UserAiKeys } from '../types/book';

interface Props {
  keys: UserAiKeys;
  onSave: (keys: UserAiKeys) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<Props> = ({ keys, onSave, onClose }) => {
  const [draft, setDraft] = useState<UserAiKeys>(keys);

  return (
    <div className="cr-modal-backdrop" onClick={onClose}>
      <div className="cr-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
          <h2 style={{ fontFamily: "'Bricolage Grotesque', sans-serif", fontSize: '1.15rem', fontWeight: 700 }}>
            Motores de IA (sin marca de agua)
          </h2>
          <button type="button" className="cr-icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        <p style={{ fontSize: '0.82rem', color: 'var(--ink-2)', marginBottom: '1.15rem', lineHeight: 1.55 }}>
          Crayon funciona gratis al instante (OCR local, Whisper local, texto e ilustraciones). Al conectar tu clave gratuita de <strong>Google AI Studio (Gemini)</strong> o <strong>Hugging Face</strong>, las ilustraciones y ediciones IA salen 100% libres de marcas de agua y con mayor velocidad.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginBottom: '1.35rem' }}>
          <div className="cr-field">
            <label>Google AI Studio / Gemini (texto, audio, OCR e imágenes sin marca)</label>
            <input
              type="password"
              className="cr-input"
              placeholder="AIza… o AQ.…"
              value={draft.gemini}
              onChange={(e) => setDraft({ ...draft, gemini: e.target.value })}
            />
          </div>

          <div className="cr-field">
            <label>Hugging Face Token (FLUX.1-schnell sin marca de agua)</label>
            <input
              type="password"
              className="cr-input"
              placeholder="hf_…"
              value={draft.hf}
              onChange={(e) => setDraft({ ...draft, hf: e.target.value })}
            />
          </div>

          <div className="cr-field">
            <label>Groq API Key (Whisper ultrarrápido + Llama 3.3)</label>
            <input
              type="password"
              className="cr-input"
              placeholder="gsk_…"
              value={draft.groq}
              onChange={(e) => setDraft({ ...draft, groq: e.target.value })}
            />
          </div>

          <div className="cr-field">
            <label>Pollinations Token (opcional · activa nologo autenticado)</label>
            <input
              type="password"
              className="cr-input"
              placeholder="Token opcional…"
              value={draft.pollinations || ''}
              onChange={(e) => setDraft({ ...draft, pollinations: e.target.value })}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" className="cr-btn cr-btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="cr-btn cr-btn-ink"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
};
