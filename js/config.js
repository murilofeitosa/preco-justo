/* Configuração do Preço Justo. Nada aqui é segredo: o token da FIPE fica só no servidor (Vercel). */
window.PJ_CONFIG = {
  // 1) Proxy próprio na Vercel (api/fipe). Usa token, cache de borda e evita bloqueio de CORS.
  proxyBase: '/api/fipe',
  // 2) Acesso direto do navegador. Funciona em hospedagem estática (GitHub Pages) se a API permitir CORS.
  directBase: 'https://fipe.api.br/api/v2',
  // Se nenhum dos dois responder, o app abre em modo demonstração, com dados de exemplo.
  requestTimeoutMs: 8000,
  dailyLimit: 500 // limite diário da API sem token, usado só para o contador na tela
};
