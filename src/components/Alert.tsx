import type { ReactNode } from 'react';

interface Props {
  variant: 'info' | 'error' | 'success';
  children: ReactNode;
}

const variants = {
  info: 'bg-primary-light text-primary',
  error: 'bg-error-light text-error-text',
  success: 'bg-accent-light text-success',
};

export function Alert({ variant, children }: Props) {
  return (
    <div
      className={`mb-3 rounded-lg px-3 py-2.5 text-[0.95rem] ${variants[variant]}`}
      role={variant === 'error' ? 'alert' : 'status'}
    >
      {children}
    </div>
  );
}
