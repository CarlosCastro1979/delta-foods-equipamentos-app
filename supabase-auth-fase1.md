# Auth Fase 1 — email OTP (toda a equipa)

## O que mudou na app
- Login deixa de ser só «escolher o nome».
- **Todos** (masters, vendedores Horeca/Ecommerce/Varejo/Dist, financeiros, Área Técnica, RC) entram com **email + código**.
- O nome da app é escolhido automaticamente a partir do email (`UTILIZADOR_EMAILS`).
- O **PIN** continua depois (2.º factor de ecrã).
- As chamadas Supabase passam a enviar o JWT Auth no `Authorization` quando há sessão; a `apikey` continua anon. Sem sessão válida a UI não abre, mas leituras/escritas ainda aceitam anon até à **Fase 2 (RLS)**.

## Checklist Supabase (dashboard)
1. Authentication → Providers → **Email** ligado (já estava `email: true` no project).
2. Authentication → Email Templates: OTP / Magic Link com remetente fiável.
3. (Opcional) Desactivar «Confirm email» longo se usarem só OTP de 6–8 dígitos.
4. Não é preciso SQL para a Fase 1 nas tabelas: as policies `USING (true)` sem `TO anon` já cobrem o role `authenticated`.

## Emails a confirmar
- Fernando / Marcelo estão com placeholders `@deltafoodsbrasil.com.br` — se o email real for outro, actualizar `UTILIZADOR_EMAILS` em `index.html`.
- RC: emails pessoais / comerciais que Carlos enviou.

## Teste manual
1. Abrir a app → ecrã de email.
2. Pedir código com um email da lista → receber OTP.
3. Confirmar → home com o nome certo → PIN como antes.
4. Mudar → limpa Auth + PIN → volta ao email.
5. Carregar um ecrã (vendas / lista) e confirmar que continua a ler dados.
