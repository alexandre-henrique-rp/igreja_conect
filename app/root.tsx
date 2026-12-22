import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import { ToastProvider } from "./components/ToastProvider";
import { useNonce } from "./lib/nonce";
import "./app.css";

export const links: Route.LinksFunction = () => [
  { rel: "icon", type: "image/x-icon", href: "/favicon.ico?v=2" },
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap",
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  // Nonce da CSP (entry.server.tsx). Todo <script> inline precisa dele.
  const nonce = useNonce();
  return (
    <html lang="pt-BR">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
        <script
          nonce={nonce}
          // O navegador esconde o nonce depois de carregar; no cliente ele é
          // undefined e a diferença é esperada.
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var m=document.cookie.match(/(?:^|;\\s*)ic-theme=([^;]+)/);var v=m?m[1]:'auto';if(v==='light'||v==='dark'){document.documentElement.setAttribute('data-theme',v);}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="bg-bg text-fg">
        <ToastProvider>{children}</ToastProvider>
        <ScrollRestoration nonce={nonce} />
        <Scripts nonce={nonce} />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Algo deu errado";
  let details = "Ocorreu um erro inesperado. Tente novamente.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    if (error.status === 404) {
      message = "Página não encontrada";
      details = "A página que você procura não existe.";
    } else if (error.status === 400) {
      message = "Requisição inválida";
      details = "Não foi possível processar sua solicitação. Tente novamente.";
    } else {
      message = `Erro ${error.status}`;
      details = error.statusText || details;
    }
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="pt-16 p-4 container mx-auto max-w-lg">
      <div className="bg-surface border border-border rounded-2xl p-8 shadow-sm text-center space-y-4">
        <div className="w-14 h-14 rounded-full bg-danger-soft flex items-center justify-center mx-auto">
          <svg className="h-7 w-7 text-danger" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h1 className="text-xl font-bold text-fg">{message}</h1>
        <p className="text-sm text-muted">{details}</p>
        <button
          type="button"
          onClick={() => window.location.href = "/app"}
          className="inline-flex items-center gap-2 px-4 py-2 bg-accent text-white rounded-lg text-sm font-medium hover:bg-accent-strong transition-colors"
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          Voltar ao início
        </button>
        {stack && (
          <pre className="w-full p-4 overflow-x-auto text-left text-xs bg-surface-2 rounded-lg border border-border">
            <code>{stack}</code>
          </pre>
        )}
      </div>
    </main>
  );
}
