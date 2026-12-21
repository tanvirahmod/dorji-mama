import { useEffect, useRef, useState } from 'react';

function isoToDisplay(iso: string): string {
  if (!iso) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function parseDisplay(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const dd = m[1].padStart(2, '0');
  const mm = m[2].padStart(2, '0');
  const yyyy = m[3];
  const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  if (d.getFullYear() !== Number(yyyy) || d.getMonth() !== Number(mm) - 1 || d.getDate() !== Number(dd)) {
    return null;
  }
  return `${yyyy}-${mm}-${dd}`;
}

export default function DateField({
  value,
  onChange,
  className = 'input',
  placeholder = 'DD/MM/YYYY',
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  id?: string;
}) {
  const [text, setText] = useState(isoToDisplay(value));
  const prevValue = useRef(value);

  useEffect(() => {
    if (value !== prevValue.current) {
      setText(isoToDisplay(value));
      prevValue.current = value;
    }
  }, [value]);

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      className={className}
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const iso = parseDisplay(e.target.value);
        if (iso) onChange(iso);
      }}
      onBlur={() => {
        const iso = parseDisplay(text);
        if (iso) {
          onChange(iso);
        } else if (text.trim() === '') {
          onChange('');
        } else {
          setText(isoToDisplay(value));
        }
      }}
    />
  );
}