import type { Metadata } from "next";
import { Manrope } from "next/font/google";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { LocaleProvider } from "@/components/i18n/LocaleProvider";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-manrope",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Lexora — Gestión Jurídica Inteligente",
    template: "%s · Lexora",
  },
  description:
    "Gestión de clientes, expedientes, archivos, plazos procesales y asistente de IA para pequeños despachos de abogados.",
};

const clientInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('lexora-theme');
    var theme = (saved === 'light' || saved === 'dark')
      ? saved
      : (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
  try {
    var savedLocale = localStorage.getItem('lexora-locale');
    var locale = (savedLocale === 'en-GB' || savedLocale === 'es') ? savedLocale : 'es';
    document.documentElement.lang = locale;
    document.documentElement.setAttribute('data-locale', locale);
  } catch (e) {
    document.documentElement.lang = 'es';
    document.documentElement.setAttribute('data-locale', 'es');
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={manrope.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: clientInitScript }} />
      </head>
      <body>
        <ThemeProvider>
          <LocaleProvider>{children}</LocaleProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
