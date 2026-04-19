import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const ziTiQuanWeiJunHei = localFont({
  src: './fonts/ZiTiQuanWeiJunHei-W2.ttf',
  variable: '--font-sans',
  display: 'swap'
});

export const metadata: Metadata = {
  title: 'AI Bento Chat',
  description: 'Modern minimalist AI chat app with Bento UI'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className={ziTiQuanWeiJunHei.variable}>{children}</body>
    </html>
  );
}
