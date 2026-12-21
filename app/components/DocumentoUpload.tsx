/**
 * Upload de documento **antes** de o registro pai existir.
 *
 * Difere do `ComprovanteUpload`, que anexa a um lançamento já salvo e por isso
 * chama um endpoint de vínculo. Aqui o arquivo precisa subir antes do submit —
 * na baixa por perda não existe `ManutencaoAtivo` ainda — então o componente
 * expõe o `uploadId` num `<input type="hidden">` e quem vincula é a action.
 *
 * Mesmo padrão já usado pelo avatar em `membros.novo`.
 *
 * Fluxo:
 * 1. `POST /api/uploads` (multipart) → 202 com `uploadId` e status PROCESSING.
 * 2. Poll em `GET /api/uploads/:id` até READY, REJECTED ou FAILED.
 * 3. READY → grava o id no hidden input, liberando o submit do formulário.
 *
 * @example
 *   <DocumentoUpload
 *     name="laudoUploadId"
 *     contextType="manutencao.laudo"
 *     label="Laudo técnico (PDF ou imagem)"
 *     required
 *   />
 */
import { useEffect, useRef, useState } from "react";

/** Tipos aceitos: laudo costuma vir como PDF digitalizado ou foto. */
const ACCEPT_PADRAO = "application/pdf,image/jpeg,image/png,image/webp";

const POLL_INTERVAL_MS = 1_500;
const MAX_POLL_ATTEMPTS = 30;

export interface DocumentoUploadProps {
  /** Nome do hidden input que carrega o `uploadId` para a action. */
  name: string;
  /** `contextType` gravado no Upload (ex.: "manutencao.laudo"). */
  contextType: string;
  /** Rótulo visível do campo. */
  label: string;
  /** Marca o campo como obrigatório na UI. A trava real é do schema. */
  required?: boolean;
  /** Tipos MIME aceitos. */
  accept?: string;
  /** Texto de ajuda abaixo do campo. */
  hint?: string;
  /** Mensagem de erro vinda da action, exibida junto ao campo. */
  error?: string;
}

type Status = "idle" | "uploading" | "processing" | "ready" | "error";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function DocumentoUpload({
  name,
  contextType,
  label,
  required = false,
  accept = ACCEPT_PADRAO,
  hint,
  error: erroExterno,
}: DocumentoUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [arquivo, setArquivo] = useState<{ nome: string; bytes: number } | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // Guarda o timer para cancelar no unmount e não vazar polling.
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, []);

  /** Consulta o status até sair de PROCESSING ou estourar as tentativas. */
  function aguardarProcessamento(id: string, tentativa = 0): void {
    if (tentativa >= MAX_POLL_ATTEMPTS) {
      setStatus("error");
      setErro("O processamento demorou mais que o esperado. Tente de novo.");
      return;
    }

    pollRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/uploads/${id}`);
        if (res.status === 200) {
          setStatus("ready");
          return;
        }
        if (res.status === 202) {
          aguardarProcessamento(id, tentativa + 1);
          return;
        }
        // 410 REJECTED (antivírus/MIME) ou 500 FAILED
        const corpo = (await res.json().catch(() => null)) as
          | { reason?: string; lastError?: string }
          | null;
        setStatus("error");
        setErro(
          corpo?.reason ??
            corpo?.lastError ??
            "Arquivo recusado. Verifique o formato e tente de novo.",
        );
        setUploadId(null);
      } catch {
        setStatus("error");
        setErro("Falha de rede ao verificar o arquivo.");
        setUploadId(null);
      }
    }, POLL_INTERVAL_MS);
  }

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setErro(null);
    setStatus("uploading");
    setArquivo({ nome: file.name, bytes: file.size });

    const formData = new FormData();
    formData.append("file", file);
    formData.append("kind", "document");
    formData.append("contextType", contextType);
    // Documento comprobatório é privado por padrão.
    formData.append("isPublic", "false");

    try {
      const res = await fetch("/api/uploads", { method: "POST", body: formData });
      const corpo = (await res.json().catch(() => null)) as
        | { uploadId?: string; error?: string; maxBytes?: number }
        | null;

      if (!res.ok || !corpo?.uploadId) {
        setStatus("error");
        setErro(
          corpo?.error === "file_too_large"
            ? `Arquivo maior que o limite de ${formatBytes(corpo.maxBytes ?? 0)}.`
            : "Não foi possível enviar o arquivo.",
        );
        return;
      }

      setUploadId(corpo.uploadId);
      setStatus("processing");
      aguardarProcessamento(corpo.uploadId);
    } catch {
      setStatus("error");
      setErro("Falha de rede ao enviar o arquivo.");
    }
  }

  function handleRemover() {
    if (pollRef.current) clearTimeout(pollRef.current);
    setUploadId(null);
    setArquivo(null);
    setStatus("idle");
    setErro(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const mensagem = erro ?? erroExterno;

  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-fg" htmlFor={`${name}-file`}>
        {label}
        {required && <span className="text-danger ml-0.5">*</span>}
      </label>

      {/* O hidden input só recebe valor quando o arquivo está READY: enquanto
          processa, o formulário não deve passar na validação do schema. */}
      <input type="hidden" name={name} value={status === "ready" && uploadId ? uploadId : ""} />

      <input
        ref={inputRef}
        id={`${name}-file`}
        type="file"
        accept={accept}
        onChange={handleChange}
        disabled={status === "uploading" || status === "processing"}
        className="block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-surface-2 file:px-4 file:py-2 file:text-sm file:font-medium file:text-fg hover:file:bg-surface-3 disabled:opacity-60"
        aria-describedby={`${name}-status`}
        aria-invalid={mensagem ? true : undefined}
      />

      <p id={`${name}-status`} className="text-xs" role="status" aria-live="polite">
        {status === "uploading" && <span className="text-muted">Enviando…</span>}
        {status === "processing" && (
          <span className="text-muted">Verificando o arquivo…</span>
        )}
        {status === "ready" && arquivo && (
          <span className="text-success">
            {arquivo.nome} ({formatBytes(arquivo.bytes)}) — pronto
          </span>
        )}
        {status === "idle" && hint && <span className="text-subtle">{hint}</span>}
      </p>

      {mensagem && (
        <p className="text-xs text-danger" role="alert">
          {mensagem}
        </p>
      )}

      {status === "ready" && (
        <button
          type="button"
          onClick={handleRemover}
          className="text-xs font-medium text-muted hover:text-danger transition-colors"
        >
          Remover arquivo
        </button>
      )}
    </div>
  );
}
