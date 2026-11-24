const btnBase =
  'min-h-11 cursor-pointer rounded-lg border px-5 py-2.5 font-medium transition-colors ' +
  'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/35 ' +
  'disabled:cursor-not-allowed disabled:border-gray-200 disabled:bg-gray-200 disabled:text-muted';

export const btn = {
  primary: `${btnBase} border-primary bg-primary text-white enabled:hover:border-primary-light enabled:hover:bg-primary-light enabled:hover:text-primary`,
  secondary: `${btnBase} border-primary-light bg-white text-primary enabled:hover:border-primary enabled:hover:bg-primary-light`,
  link: 'mb-3 cursor-pointer py-1 font-medium text-primary transition-colors hover:text-primary-dark focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/35',
};

export const control = (hasError?: boolean) =>
  'block w-full min-h-11 rounded-[7px] border bg-bg px-3 py-2.5 text-dark transition ' +
  'placeholder:text-muted focus:bg-white focus:outline-none focus:border-primary focus:ring-3 focus:ring-primary-light ' +
  'read-only:bg-gray-100 read-only:text-muted disabled:bg-gray-100 disabled:text-muted ' +
  (hasError ? 'border-error' : 'border-line');

export const card = 'rounded-lg border border-primary-light bg-white px-4 py-5 sm:p-7';
export const cardTitle = 'mb-2 text-lg font-semibold text-dark focus:outline-none';
export const label = 'mb-1 block text-sm font-medium text-dark';
export const hint = 'mb-1.5 text-[13px] text-muted';
export const requiredMark = 'text-error';
