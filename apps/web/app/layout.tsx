import type { Metadata } from "next";
import { Geist, Geist_Mono, Pacifico } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import Providers from "@/components/Providers";

const pacifico = Pacifico({ weight: "400", subsets: ["latin"], display: "swap", variable: "--font-pacifico" });
const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "CheckFlow — Checklist e pendências entre setores",
  description: "Checklists dinâmicos com tramitação de pendências entre setores",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/remixicon@4.3.0/fonts/remixicon.css" />
        <Script
          id="tema-inicial"
          // roda antes da 1ª pintura (evita flash de tema errado); padrão é claro
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `try {
              var t = localStorage.getItem('checklist-theme');
              if (t !== 'dark') document.documentElement.classList.add('light-theme');
            } catch (e) {
              document.documentElement.classList.add('light-theme');
            }`,
          }}
        />
        <style>{`
          :root {
            --bg-0: #000000;
            --bg-1: #131313;
            --bg-2: #1E1E1E;
            --bg-3: #292929;
            --border: rgba(239,68,68,0.3);
            --border-subtle: rgba(239,68,68,0.15);
            --text-1: #FFFFFF;
            --text-2: #CCCCCC;
            --text-3: #999999;
            --accent: #38BDF8;
            --accent-dim: rgba(56,189,248,0.14);
            --c-ok: #38BDF8;
            --c-ok-dim: rgba(56,189,248,0.12);
            --c-success: #22C55E;
            --c-warn: #F59E0B;
            --c-warn-dim: rgba(245,158,11,0.12);
            --c-err: #EF4444;
            --c-err-dim: rgba(239,68,68,0.12);
            --c-neutral: #888888;
          }
          html:not(.light-theme) body { font-weight: 700; }
          html:not(.light-theme) input,
          html:not(.light-theme) textarea,
          html:not(.light-theme) select { font-weight: 600; }
          .light-theme {
            --bg-0: #F0F7FF;
            --bg-1: #FFFFFF;
            --bg-2: #E8F4FD;
            --bg-3: #D0EAFA;
            --border: rgba(14,165,233,0.2);
            --border-subtle: rgba(14,165,233,0.09);
            --text-1: #0C1A2E;
            --text-2: #1A5A8A;
            --text-3: #5A8AAA;
            --accent: #0EA5E9;
            --accent-dim: rgba(14,165,233,0.12);
            --c-success: #16A34A;
          }
          * { box-sizing: border-box; }
          body { background: var(--bg-0); color: var(--text-1); }
          ::-webkit-scrollbar { width: 4px; height: 4px; }
          ::-webkit-scrollbar-track { background: transparent; }
          ::-webkit-scrollbar-thumb { background: var(--border); border-radius: 2px; }
          ::selection { background: rgba(56,189,248,0.25); }
        `}</style>
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} ${pacifico.variable} antialiased`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
