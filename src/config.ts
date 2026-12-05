/**
 * ID do cliente OAuth do Google. Não é segredo: o Google só aceita login vindo do endereço
 * autorizado (edugaspars.github.io). Quem publicar outra cópia pode trocar via VITE_GOOGLE_CLIENT_ID.
 */
export const GOOGLE_CLIENT_ID: string =
  import.meta.env.VITE_GOOGLE_CLIENT_ID || '724086226556-b0ba36ll8hrrkbn5it9isc7pd1hldj51.apps.googleusercontent.com';
