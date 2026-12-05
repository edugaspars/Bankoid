/**
 * ID do cliente OAuth do Google (não é segredo: só funciona no endereço autorizado no Google Cloud).
 * Cada pessoa que publicar sua própria cópia do app cria o seu. Ver README.
 */
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
