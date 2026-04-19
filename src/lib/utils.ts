import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function formatDateLabel(date: string) {
  const value = new Date(date);
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(value);
}

export function guessTitle(content: string) {
  const text = content.replace(/\s+/g, ' ').trim();
  if (!text) return '新会话';
  return text.slice(0, 28);
}
