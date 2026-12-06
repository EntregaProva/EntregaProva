import { useId, useRef, useState } from "react";
import {
  appearances, defaults, readPreferences, savePreferences, signalFeedback, sizes, strengths,
  unlockFeedbackAudio, visionModes, type DisplayPreferences,
} from "../accessibility.ts";
import "./AccessibilitySettings.css";

export default function AccessibilitySettings() {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [value, setValue] = useState(readPreferences);
  const update = (patch: Partial<DisplayPreferences>) => {
    const next = { ...value, ...patch };
    setValue(next);
    savePreferences(next);
  };
  return (
    <>
      <button type="button" className="button secondary settings-trigger" onClick={() => {
        setValue(readPreferences());
        ref.current?.showModal();
      }}>Acessibilidade</button>
      <dialog ref={ref} aria-labelledby={title} className="accessibility-settings">
        <h2 id={title}>Acessibilidade</h2>
        <label>Aparência
          <select value={value.appearance} onChange={event => update({ appearance: event.target.value as DisplayPreferences["appearance"] })}>
            {Object.entries(appearances).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>Paleta para daltonismo
          <select value={value.vision} onChange={event => update({ vision: event.target.value as DisplayPreferences["vision"] })}>
            {Object.entries(visionModes).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>Intensidade da paleta
          <select value={value.strength} disabled={value.vision === "standard"}
            onChange={event => update({ strength: event.target.value as DisplayPreferences["strength"] })}>
            {Object.entries(strengths).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>Tamanho do texto
          <select value={value.size} onChange={event => update({ size: event.target.value as DisplayPreferences["size"] })}>
            {Object.entries(sizes).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="settings-check"><input type="checkbox" checked={value.sound} onChange={event => {
          update({ sound: event.target.checked });
          unlockFeedbackAudio();
        }} /> Sinais sonoros</label>
        {typeof navigator.vibrate === "function" && <label className="settings-check">
          <input type="checkbox" checked={value.vibration} onChange={event => update({ vibration: event.target.checked })} /> Vibração
        </label>}
        <div className="settings-preview" aria-label="Prévia de estados">
          <span className="status warning">◷ Pendente</span>
          <span className="status success">✓ Conferida</span>
          <span className="status danger-status">! Rejeitada</span>
        </div>
        <div className="form-actions">
          {(value.sound || value.vibration) && <button type="button" className="button secondary" onClick={() => {
            unlockFeedbackAudio();
            signalFeedback("captured");
          }}>Testar sinais</button>}
          <button type="button" className="button secondary" onClick={() => update(defaults)}>Restaurar padrão</button>
          <form method="dialog"><button className="button primary">Fechar</button></form>
        </div>
      </dialog>
    </>
  );
}
