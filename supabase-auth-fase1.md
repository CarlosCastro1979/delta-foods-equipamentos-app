# Auth — 1.ª vez código DF-… ; dia-a-dia email + PIN

## Fluxo correcto
1. **1.ª vez** (ou outro utilizador): email + **código de acesso** `DF-XXXX-XXXX` (password Auth no Supabase).
2. Ao abrir um canal: criar **PIN de 4 dígitos** (uma vez).
3. **Dia-a-dia / Mudar**: email + **PIN**. O código DF-… **não** volta a ser pedido.
4. Só se escolheres «Outro utilizador / código de acesso» é que limpa a sessão Auth e pede DF-… outra vez.

JWT Auth mantém-se em segundo plano (RLS). O PIN é o bloqueio de ecrã.

## Supabase (criar users — uma vez)
1. **Autenticação** → **Usuários** → Adicionar (ou redefinir password)
2. Email + password = código `DF-…` (confirmação automática)
3. Sem isto o «Entrar com código» falha

## Dica se o código «não aceita»
Cola `DF-XXXX-XXXX` **sem espaços** no início/fim (maiúsculas). Um espaço a mais = «incorrecto».
