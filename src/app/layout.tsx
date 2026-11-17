import type { Metadata } from 'next';
import { Lora } from 'next/font/google';
import './globals.css';

// Lora — open-licence serif from Google Fonts, self-hosted by next/font
const lora = Lora({
  subsets: ['latin'],
  variable: '--font-lora',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Dead Link Graveyard',
  description:
    'Find broken links in any page or document and retrieve archived copies from the Wayback Machine.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={lora.variable}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body>{children}</body>
    </html>
  );
}
