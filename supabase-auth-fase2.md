# Auth Fase 2 — RLS + equipa

## Objectivo
Bloquear leituras/escritas anónimas nas tabelas e no Storage `contratos`. Só JWT Auth com email em `delta_equipa` passa.

## Ordem (não inverter)
1. **Mergir / publicar a app** desta branch (headers com JWT; sync só após Auth; Storage autenticado).
2. Confirmar que a equipa consegue entrar com código de acesso e ver dados (ainda com policies antigas).
3. No Supabase SQL Editor, correr `supabase-rls-fase2.sql`.
4. Testar: sem login → API anon falha; com login → dados e anexos OK.

Se correres o SQL **antes** de publicar a app, browsers antigos (só anon) deixam de carregar.

## O que o SQL faz
- Cria `public.delta_equipa` e faz seed dos emails da equipa.
- Função `delta_email_na_equipa()` (`security definer`).
- Remove policies permissivas (`anon all …`) das tabelas da app.
- Cria `equipa_all_<tabela>` para `authenticated`.
- Torna o bucket `contratos` **privado** e policies Storage só para equipa.

## Checklist dashboard
1. Authentication → URL Configuration (já da Fase 1).
2. SQL Editor → colar `supabase-rls-fase2.sql` → Run.
3. Table Editor → `delta_equipa` → confirmar emails activos.
4. Storage → bucket `contratos` → Public = **off**.
5. (Opcional) Authentication → Users: confirmar contas criadas pelos código de acessos.

## App
- `supaAuthHeaders` / `authBearerToken` / `HEADERS` usam JWT quando há sessão.
- Boot cloud (`sincronizarListaClientes`, probe, etc.) só corre com `sessaoAuthValida()`.
- Após login, `sincronizarDadosPosAuth()` corre uma vez.
- Previsão / orçamento / docs de contratos: fetch Storage autenticado (sem `/object/public/`).

## Novos colegas
1. Acrescentar email em `UTILIZADOR_EMAILS` na app.
2. `insert into delta_equipa (email, nome, papel) values (…) on conflict …`.
3. Pedir código de acesso.

## Limitações conscientes
- Qualquer email em `delta_equipa` vê **todas** as linhas (ainda sem RLS por vendedor).
- Auth `/otp` com `create_user` ainda cria user Auth; RLS impede dados se o email não estiver em `delta_equipa`.
- PIN continua 2.º factor de ecrã (não é Auth API).
