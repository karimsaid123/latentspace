import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import LivingMeadowBackdrop from "@/components/LivingMeadowBackdrop";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://latentspace.science"),
  title: "Latent Space — Tech Markets & Frontier AI Intelligence",
  description:
    "Investing-first tech stock terminal, calibrated Glass-Box XGBoost forecasts, frontier AI news dispatches, and independent model benchmarks.",
  openGraph: {
    title: "Latent Space — Tech Markets & Frontier AI Intelligence",
    description:
      "Investing-first tech stock terminal, calibrated Glass-Box XGBoost forecasts, frontier AI news dispatches, and independent model benchmarks.",
    url: "https://latentspace.science",
    siteName: "Latent Space",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Latent Space — Tech Markets & Frontier AI Intelligence",
    description:
      "Investing-first tech stock terminal, calibrated Glass-Box XGBoost forecasts, frontier AI news dispatches, and independent model benchmarks.",
  },
  icons: {
    icon: [
      { url: '/icon.svg?v=2', type: 'image/svg+xml' },
      { url: '/favicon.ico?v=2', sizes: '32x32' },
    ],
    shortcut: '/favicon.ico?v=2',
    apple: '/icon.svg?v=2',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var saved = localStorage.getItem('latentspace-theme');
                  if (saved === 'dark') {
                    document.documentElement.classList.add('dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="relative min-h-screen bg-[#EAF4EE] dark:bg-[#0B1B13] text-[#14261B] dark:text-[#EAF6EC] antialiased selection:bg-[#CBEAD3] selection:text-[#14261B]">
        <LivingMeadowBackdrop />
        <div className="relative z-10 min-h-screen flex flex-col">
          {children}
        </div>
      </body>
    </html>
  );
}
