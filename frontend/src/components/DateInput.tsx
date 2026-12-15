import { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';

interface DateInputProps {
  value: string;
  onChange: (isoDate: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
}

function isoToDisplay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function displayToIso(display: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(display.trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 9999) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function formatMaskedDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Date input that always displays and accepts dates in DD/MM/YYYY format
 * regardless of browser/OS locale, while keeping YYYY-MM-DD value semantics.
 */
export function DateInput({
  value,
  onChange,
  min,
  max,
  required,
  disabled,
  className = '',
  'aria-label': ariaLabel,
}: DateInputProps) {
  const [display, setDisplay] = useState(() => isoToDisplay(value));
  const textInputRef = useRef<HTMLInputElement>(null);
  const pickerInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDisplay(isoToDisplay(value));
  }, [value]);

  const validateAndSyncValidity = (nextDisplay: string, nextIso: string | null) => {
    const el = textInputRef.current;
    if (!el) return;
    if (!nextDisplay) {
      el.setCustomValidity('');
      return;
    }
    if (!nextIso) {
      el.setCustomValidity('Vui lòng nhập ngày hợp lệ theo định dạng dd/mm/yyyy.');
      return;
    }
    if (min && nextIso < min) {
      el.setCustomValidity(`Ngày phải từ ${isoToDisplay(min)} trở đi.`);
      return;
    }
    if (max && nextIso > max) {
      el.setCustomValidity(`Ngày không được sau ${isoToDisplay(max)}.`);
      return;
    }
    el.setCustomValidity('');
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Allow pasting YYYY-MM-DD directly
    const isoPaste = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
    const nextDisplay = isoPaste ? `${isoPaste[3]}/${isoPaste[2]}/${isoPaste[1]}` : formatMaskedDigits(raw);
    setDisplay(nextDisplay);

    if (!nextDisplay) {
      validateAndSyncValidity('', null);
      if (!required) onChange('');
      return;
    }

    const parsedIso = displayToIso(nextDisplay);
    validateAndSyncValidity(nextDisplay, parsedIso);
    if (parsedIso) {
      onChange(parsedIso);
    }
  };

  const handleBlur = () => {
    if (!display) {
      if (!required && value) onChange('');
      validateAndSyncValidity('', null);
      return;
    }
    const parsedIso = displayToIso(display);
    if (!parsedIso) {
      const fallback = isoToDisplay(value);
      setDisplay(fallback);
      validateAndSyncValidity(fallback, value || null);
    } else {
      validateAndSyncValidity(display, parsedIso);
    }
  };

  const openNativePicker = () => {
    if (disabled) return;
    const picker = pickerInputRef.current;
    if (!picker) return;
    if (typeof picker.showPicker === 'function') {
      try {
        picker.showPicker();
      } catch {
        // Native click on the overlaid date input handles browsers without showPicker
      }
    }
  };

  return (
    <div className={`relative flex items-center gap-1.5 ${className}`}>
      <input
        ref={textInputRef}
        type="text"
        inputMode="numeric"
        placeholder="dd/mm/yyyy"
        aria-label={ariaLabel}
        required={required}
        disabled={disabled}
        value={display}
        onChange={handleTextChange}
        onBlur={handleBlur}
        className="min-w-0 flex-1 bg-transparent text-inherit outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
      />
      <span
        className={`relative inline-flex h-4 w-4 shrink-0 items-center justify-center text-slate-400 hover:text-violet-500 ${
          disabled ? 'pointer-events-none opacity-50' : 'cursor-pointer'
        }`}
        title="Chọn ngày trên lịch"
      >
        <Calendar className="h-3.5 w-3.5" />
        <input
          ref={pickerInputRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          disabled={disabled}
          min={min}
          max={max}
          value={value}
          onClick={openNativePicker}
          onChange={(e) => {
            const nextIso = e.target.value;
            setDisplay(isoToDisplay(nextIso));
            validateAndSyncValidity(isoToDisplay(nextIso), nextIso || null);
            onChange(nextIso);
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </span>
    </div>
  );
}
