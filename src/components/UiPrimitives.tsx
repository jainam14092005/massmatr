import React from 'react';
import { Utensils } from 'lucide-react';

export function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="bg-white border border-[#E2DDD0] rounded-xl p-5">
      <div className="text-xs font-medium text-[#5A605D]">{label}</div>
      <div className="mt-2 text-2xl font-semibold tracking-tight text-[#183C32] tabular-nums">
        {value}
      </div>
      {hint ? (
        <div className="mt-1.5 text-xs text-[#6B716E] tabular-nums">{hint}</div>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-[#FAF8F2] border border-[#E2DDD0] rounded-xl p-8 text-center">
      <h3 className="text-base font-semibold text-[#183C32]">{title}</h3>
      <p className="mt-1.5 text-sm text-[#5A605D] max-w-md mx-auto">{description}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-sm font-medium hover:bg-[#112C24] transition-colors cursor-pointer"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-12 bg-[#ECE7DA]/70 rounded-lg animate-pulse"
        />
      ))}
    </div>
  );
}

export function MealImageFrame({
  src,
  alt,
  title,
  className = 'h-48 w-full',
}: {
  src?: string | null;
  alt: string;
  title: string;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} bg-gradient-to-br from-[#183C32] to-[#264E42] flex flex-col items-center justify-center p-4 text-[#F6F3EA]`}
      >
        <Utensils className="w-7 h-7 text-[#A4B88B] mb-2" />
        <span className="text-xs font-medium text-center line-clamp-2">{title}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover`}
    />
  );
}

export function StatusText({
  status,
}: {
  status: string;
}) {
  const normalized = status.toLowerCase();
  const color =
    normalized === 'active' ||
    normalized === 'approved' ||
    normalized === 'paid' ||
    normalized === 'captured' ||
    normalized === 'resolved'
      ? 'text-[#183C32]'
      : normalized === 'pending' ||
          normalized === 'trial' ||
          normalized === 'paused' ||
          normalized === 'in_progress' ||
          normalized === 'issued'
        ? 'text-[#9A5B13]'
        : 'text-[#A62B2B]';

  return (
    <span className={`text-xs font-semibold capitalize ${color}`}>
      {status.replaceAll('_', ' ')}
    </span>
  );
}
