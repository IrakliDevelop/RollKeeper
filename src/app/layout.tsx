import type { Metadata } from 'next';
import './globals.css';
import './fieldnotes-context-menu.css';
import ErrorBoundary from '@/components/ui/feedback/ErrorBoundary';
import { ThemeProviderWrapper } from './ThemeProviderWrapper';
import { MotionProvider } from './MotionProvider';
import { PersistedStores } from '@/components/PersistedStores';
import { StorageBlockedBanner } from '@/components/ui/feedback/StorageBlockedBanner';
import { ConfirmDialogHost } from '@/components/ui/feedback/confirm-dialog';
import { storageFallbackScript } from '@/lib/browserStorage';
import { themeScript } from './themeScript';
import { FONT_VARIABLES } from './fonts';

export const metadata: Metadata = {
  title: 'Rollkeeper',
  description: 'Rollkeeper is a character sheet for the game of D&D 5e.',
  icons: {
    icon: '/rollkeeper_favicon.svg',
    shortcut: '/rollkeeper_favicon.svg',
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={FONT_VARIABLES} suppressHydrationWarning>
      <head>
        {/* First, so no later script reads storage the browser refuses. */}
        <script dangerouslySetInnerHTML={{ __html: storageFallbackScript }} />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="antialiased" suppressHydrationWarning={true}>
        <ThemeProviderWrapper>
          <MotionProvider>
            <StorageBlockedBanner />
            <PersistedStores />
            <ErrorBoundary>{children}</ErrorBoundary>
            <ConfirmDialogHost />
          </MotionProvider>
        </ThemeProviderWrapper>
      </body>
    </html>
  );
}
