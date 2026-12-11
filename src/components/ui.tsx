import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { IconCheck, IconClose, IconEye, IconEyeOff, IconPhoto, IconSearch } from './icons';

/* ------------------------------------------------------------------ toasts */

interface Toast {
  id: number;
  title?: string;
  message: string;
  tone: 'ok' | 'error';
}

interface ToastApi {
  toast: (message: string, opts?: { title?: string; tone?: 'ok' | 'error' }) => void;
  error: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const counter = useRef(0);

  const push = useCallback((message: string, opts?: { title?: string; tone?: 'ok' | 'error' }) => {
    const id = ++counter.current;
    setItems((prev) => [...prev, { id, message, title: opts?.title, tone: opts?.tone ?? 'ok' }]);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 5200);
  }, []);

  const value = useMemo<ToastApi>(
    () => ({ toast: push, error: (message: string) => push(message, { tone: 'error', title: 'Action failed' }) }),
    [push],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-wrap" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.tone === 'error' ? 'error' : ''}`}>
            <div style={{ color: t.tone === 'error' ? '#ffa6a2' : '#e9cd7a', paddingTop: 1 }}>
              {t.tone === 'error' ? <IconClose size={17} /> : <IconCheck size={17} />}
            </div>
            <div className="toast-body">
              {t.title ? <strong>{t.title}</strong> : null}
              {t.message}
            </div>
            <button
              className="pw-toggle"
              style={{ position: 'static', transform: 'none' }}
              onClick={() => setItems((prev) => prev.filter((x) => x.id !== t.id))}
              aria-label="Dismiss notification"
            >
              <IconClose size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

/* ------------------------------------------------------------------ layout */

export function Card({
  children,
  className = '',
  gold = false,
}: {
  children: ReactNode;
  className?: string;
  gold?: boolean;
}) {
  return <section className={`card ${gold ? 'gold-edge' : ''} ${className}`}>{children}</section>;
}

export function CardHead({
  title,
  sub,
  action,
}: {
  title: string;
  sub?: string;
  action?: ReactNode;
}) {
  return (
    <div className="card-head">
      <h2>
        {title}
        {sub ? <span className="sub">{sub}</span> : null}
      </h2>
      {action}
    </div>
  );
}

export function Stat({
  label,
  value,
  foot,
  accent = false,
  gold = false,
}: {
  label: string;
  value: ReactNode;
  foot?: string;
  accent?: boolean;
  gold?: boolean;
}) {
  return (
    <div className={`stat ${accent ? 'accent' : ''}`}>
      <span className="label">{label}</span>
      <span className={`value ${gold ? 'gold' : ''}`}>{value}</span>
      {foot ? <span className="foot">{foot}</span> : null}
    </div>
  );
}

export function Badge({
  children,
  tone = 'grey',
  pip = false,
  className = '',
}: {
  children: ReactNode;
  tone?: 'gold' | 'green' | 'amber' | 'red' | 'grey';
  pip?: boolean;
  className?: string;
}) {
  return (
    <span className={`badge ${tone} ${className}`}>
      {pip ? <span className="pip pulse" /> : null}
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  children,
  className = '',
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`field ${className}`}>
      <label>{label}</label>
      {children}
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export function Empty({ text, icon }: { text: string; icon?: ReactNode }) {
  return (
    <div className="empty">
      {icon ?? <IconSearch size={26} />}
      <span>{text}</span>
    </div>
  );
}

export function Loading({ label = 'Loading secure data…' }: { label?: string }) {
  return (
    <div className="empty">
      <span className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <div className="list">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton" style={{ height: 68 }} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------- modal */

export function Modal({
  open,
  title,
  sub,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  sub?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            {sub ? <p>{sub}</p> : null}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <IconClose size={17} />
          </button>
        </div>
        {children}
        {footer ? <div style={{ marginTop: 18 }}>{footer}</div> : null}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- password */

export function PasswordInput({
  value,
  onChange,
  placeholder = '••••••••',
  autoComplete = 'current-password',
  id,
  required = true,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  id?: string;
  required?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw-wrap">
      <input
        id={id}
        className="input"
        type={show ? 'text' : 'password'}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="pw-toggle"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide password' : 'Show password'}
      >
        {show ? <IconEyeOff size={17} /> : <IconEye size={17} />}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------ photo picker */

const MAX_EDGE = 1280;

/** Downscales a camera/gallery image in the browser so uploads stay small. */
async function compress(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read that image file.'));
    reader.readAsDataURL(file);
  });

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Unsupported image.'));
      img.src = dataUrl;
    });
    const scale = Math.min(1, MAX_EDGE / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return dataUrl;
  }
}

export function PhotoPicker({
  value,
  onChange,
  label = 'Attach photo',
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      onChange(await compress(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not attach that photo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {value ? (
        <div className="photo-preview">
          <img src={value} alt="Attachment preview" />
          <button type="button" className="remove" onClick={() => onChange(null)} aria-label="Remove photo">
            <IconClose size={15} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="dropzone"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
        >
          {busy ? <span className="spinner" /> : <IconPhoto size={19} />}
          <span>{busy ? 'Processing photo…' : 'Tap to take a photo or choose from gallery'}</span>
        </button>
      )}
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={handleFile} />
      {error ? <span className="hint" style={{ color: '#ffa6a2' }}>{error}</span> : null}
    </div>
  );
}

export function PhotoThumb({
  src,
  onClick,
}: {
  src: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ padding: 0, border: 'none', background: 'none', cursor: 'pointer' }}
      aria-label="Open attached photo"
    >
      <img className="thumb" src={src} alt="Attached evidence" />
    </button>
  );
}

export function PhotoViewer({
  src,
  onClose,
}: {
  src: string | null;
  onClose: () => void;
}) {
  if (!src) return null;
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div style={{ maxWidth: 720, width: '100%', padding: 8 }} onClick={(e) => e.stopPropagation()}>
        <img src={src} alt="Evidence attachment" style={{ width: '100%', borderRadius: 16 }} />
        <button className="btn block" style={{ marginTop: 10 }} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
