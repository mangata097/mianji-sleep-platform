import type { ReactNode } from 'react';

interface FieldProps {
  label: string;
  value: string | number | boolean;
  onChange: (value: string) => void;
  type?: 'text' | 'number' | 'time';
  options?: string[];
  disabled?: boolean;
  multiline?: boolean;
  placeholder?: string;
}

export function Field({ label, value, onChange, type = 'text', options, disabled, multiline, placeholder }: FieldProps) {
  return <label className={`field ${multiline ? 'field-wide' : ''}`}>
    <span>{label}</span>
    {options ? <select value={String(value ?? '')} disabled={disabled} onChange={(event) => onChange(event.target.value)}><option value="">请选择</option>{options.map((item) => <option value={item} key={item}>{item}</option>)}</select>
      : multiline ? <textarea value={String(value ?? '')} placeholder={placeholder} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
        : <input type={type} value={String(value ?? '')} placeholder={placeholder} disabled={disabled} onChange={(event) => onChange(event.target.value)} />}
  </label>;
}

export function Card({ number, title, dark, children, action }: { number?: string; title: string; dark?: boolean; children: ReactNode; action?: ReactNode }) {
  return <article className={`card ${dark ? 'card-dark' : ''}`}>
    <div className="card-heading"><div>{number && <span className="section-number">{number}</span>}<h2>{title}</h2></div>{action}</div>
    {children}
  </article>;
}

export function Toast({ message }: { message: string }) {
  return <div className={`toast ${message ? 'show' : ''}`}>{message}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
