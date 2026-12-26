import React from 'react';

interface AuthFieldProps {
  id: string;
  label: string;
  type?: string;
  autoComplete?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  icon?: React.ReactNode;
  prefix?: string;
  trailing?: React.ReactNode;
  rightLabelSlot?: React.ReactNode;
  error?: string;
  disabled?: boolean;
  compact?: boolean;
}

export function AuthField({
  id,
  label,
  type = 'text',
  autoComplete,
  value,
  onChange,
  placeholder,
  icon,
  prefix,
  trailing,
  rightLabelSlot,
  error,
  disabled,
  compact = false,
}: AuthFieldProps) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="block text-[12.5px] font-medium tracking-[-0.005em] text-[#173B37] dark:text-[#DCF1EA]"
        >
          {label}
        </label>
        {rightLabelSlot}
      </div>

      <div
        className={`group flex items-center gap-2.5 rounded-2xl border bg-white/75 backdrop-blur-md transition-all duration-200 focus-within:border-[#17675F] focus-within:bg-white/95 focus-within:shadow-[0_0_0_4px_rgba(165,220,208,0.34)] dark:bg-[#0B2622]/75 dark:focus-within:border-[#A5DCD0] dark:focus-within:bg-[#0E2E2A]/95 dark:focus-within:shadow-[0_0_0_4px_rgba(165,220,208,0.16)] ${
          compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
        } ${
          error
            ? 'border-[#C62847]/55 focus-within:border-[#C62847] focus-within:shadow-[0_0_0_4px_rgba(198,40,71,0.12)]'
            : 'border-[#17675F]/14 hover:border-[#17675F]/28 dark:border-[#A5DCD0]/18 dark:hover:border-[#A5DCD0]/32'
        } ${disabled ? 'opacity-60' : ''}`}
      >
        {icon && (
          <span
            className={`shrink-0 transition-colors ${
              error
                ? 'text-[#C62847] dark:text-[#FDA4AF]'
                : 'text-[#287A70] group-focus-within:text-[#17675F] dark:text-[#A5DCD0]/85 dark:group-focus-within:text-[#A5DCD0]'
            }`}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
        {prefix && (
          <span className="shrink-0 text-sm font-medium text-[#287A70] dark:text-[#A5DCD0]">
            {prefix}
          </span>
        )}
        <input
          id={id}
          type={type}
          autoComplete={autoComplete}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="min-w-0 flex-1 bg-transparent text-base font-medium text-[#112A26] placeholder:text-[#4D6E68]/58 outline-none disabled:cursor-not-allowed sm:text-[14.5px] dark:text-[#F0FAF7] dark:placeholder:text-[#A5DCD0]/45"
        />
        {trailing && <span className="shrink-0">{trailing}</span>}
      </div>

      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="mt-1.5 text-[11.5px] font-medium text-[#B4233C] dark:text-[#FDA4AF]"
        >
          {error}
        </p>
      )}
    </div>
  );
}
