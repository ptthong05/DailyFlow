import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Check, X } from 'lucide-react';
import { getPasswordChecks } from '../utils/validation';

interface PasswordInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  showStrength?: boolean;
  hasError?: boolean;
  containerClassName?: string;
}

export const PasswordInput: React.FC<PasswordInputProps> = ({
  value,
  onChange,
  showStrength = false,
  hasError = false,
  containerClassName = '',
  className = '',
  placeholder = '••••••••',
  ...rest
}) => {
  const [visible, setVisible] = useState(false);
  const checks = showStrength ? getPasswordChecks(value) : null;

  const rules: Array<{ ok: boolean; label: string }> = checks
    ? [
        { ok: checks.minLen, label: 'Tối thiểu 8 ký tự' },
        { ok: checks.hasUpper, label: 'Chữ in hoa (A-Z)' },
        { ok: checks.hasLower, label: 'Chữ thường (a-z)' },
        { ok: checks.hasNumber, label: 'Chữ số (0-9)' },
        { ok: checks.hasSpecial, label: 'Ký hiệu đặc biệt (!@#$...)' },
      ]
    : [];

  return (
    <div className={containerClassName}>
      <div
        className={`flex items-center gap-2.5 rounded-2xl border bg-white px-3.5 py-2.5 focus-within:border-violet-500 dark:bg-slate-800 ${
          hasError ? 'border-rose-400 dark:border-rose-600' : 'border-slate-200 dark:border-slate-700'
        }`}
      >
        <Lock className="h-4 w-4 shrink-0 text-slate-400" />
        <input
          {...rest}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          className={`w-full bg-transparent text-sm outline-none dark:text-white ${className}`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          tabIndex={-1}
          aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          title={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          className="shrink-0 rounded-lg p-0.5 text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {showStrength && value.length > 0 && (
        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 rounded-2xl border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] dark:border-slate-700/60 dark:bg-slate-800/70">
          {rules.map((r) => (
            <div
              key={r.label}
              className={`flex items-center gap-1.5 ${
                r.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {r.ok ? <Check className="h-3 w-3 shrink-0" /> : <X className="h-3 w-3 shrink-0 text-slate-400" />}
              <span>{r.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
