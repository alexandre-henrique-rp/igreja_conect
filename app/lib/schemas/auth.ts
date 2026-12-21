/**
 * Schemas Zod para o formulário de login (S01-T02).
 *
 * Diferem de `app/lib/validators/auth.ts`, que validava payload JSON do
 * endpoint `/api/auth/login` — removido na Fase 13 por nunca ter sido
 * registrado em `app/routes.ts`. Aqui o input vem de um `<form>` HTML:
 * `manterConectado` é uma string de checkbox que precisa ser coagida para
 * boolean.
 */
import { z } from "zod";

const SENHA_REGEX = /^(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]).{8,128}$/;
const SENHA_ERRO = "A senha deve ter no mínimo 8 caracteres, incluindo 1 letra maiúscula, 1 número e 1 caractere especial (!@#$%^&*...).";

/**
 * Schema do payload de login (form HTML).
 *
 * - `email`: obrigatório, formato de e-mail.
 * - `senha`: obrigatória, 1 a 200 chars (limite anti-DoS).
 * - `manterConectado`: opcional, coerced de string ("on"/"true"/"false")
 *   ou boolean nativo.
 */
export const LoginSchema = z.object({
  email: z
    .string()
    .min(1, "E-mail obrigatório.")
    .max(120, "E-mail muito longo.")
    .email("E-mail inválido. Verifique o formato."),
  senha: z
    .string()
    .min(1, "Senha obrigatória.")
    .max(200, "Senha muito longa."),
  manterConectado: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => {
      if (typeof v === "boolean") return v;
      if (v === "on" || v === "true" || v === "1") return true;
      if (v === "off" || v === "false" || v === "0" || v === "") return false;
      return undefined;
    }),
});

/**
 * Tipo inferido do LoginSchema (exportado para uso em action/loader).
 * Renomeado para `LoginFormInput` para não colidir com `LoginInput` do
 * `validators/auth.ts`.
 */
export type LoginFormInput = z.infer<typeof LoginSchema>;

/**
 * Schema para criação de senha via convite (form HTML).
 * Valida complexidade: 1 maiúscula, 1 número, 1 especial, ≥ 8 chars.
 */
export const SenhaConviteSchema = z
  .object({
    senha: z.string().regex(SENHA_REGEX, SENHA_ERRO),
    confirmarSenha: z.string().min(1, "Confirmação de senha obrigatória."),
  })
  .refine((data) => data.senha === data.confirmarSenha, {
    message: "As senhas não conferem.",
    path: ["confirmarSenha"],
  });

export type SenhaConviteInput = z.infer<typeof SenhaConviteSchema>;

/*
 * Os schemas `RecuperarSenhaStep1Schema` e `RecuperarSenhaStep2Schema` foram
 * removidos junto com o formulário público de redefinição de senha.
 *
 * O passo 2 gravava a senha sem verificar o passo 1: bastava um POST com
 * `step=redefinir` e o e-mail da vítima. A rota `/recuperar-senha` virou página
 * informativa e a redefinição passou a ser o fluxo de convite
 * (`convite.server.ts` + `SenhaConviteSchema` acima), que é autenticado,
 * tokenizado e de uso único.
 */
