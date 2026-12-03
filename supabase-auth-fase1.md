# Auth — email + código de 6 dígitos (toda a equipa)

## O que a app faz
- Login: **email → código de 6 dígitos** (sem clicar em links).
- O nome na app vem automaticamente do email (`UTILIZADOR_EMAILS`).
- O **PIN** continua depois (2.º factor de ecrã, só na 1.ª abertura de um canal).
- Reenviar código tem **cooldown de 60s** (evita o rate limit do Supabase).
- Link do email fica só em «opções avançadas» (último recurso / Outlook antigo).
- JWT Auth no `Authorization` quando há sessão. **Fase 2 (RLS):** `supabase-auth-fase2.md`.

## OBRIGATÓRIO no Supabase (senão o email continua cheio de links)

Authentication → Email Templates → **Magic Link** e também **Confirm signup**:

Substituir o corpo por algo assim (sem botão Log In / sem `{{ .ConfirmationURL }}`):

```html
<h2>Delta Foods — código de acesso</h2>
<p>O teu código é:</p>
<p style="font-size:28px;letter-spacing:6px;"><strong>{{ .Token }}</strong></p>
<p>Escreve estes 6 dígitos na app. Não precisas de clicar em nenhum link.</p>
```

Subject sugerido: `Código Delta Foods: {{ .Token }}`

Sem este passo, o Supabase manda o template antigo com magic link / Safe Links do Outlook e a equipa volta à confusão.

## Checklist URL (manter)
1. Providers → **Email** ligado.
2. URL Configuration:
   - **Site URL:** `https://carloscastro1979.github.io/delta-foods-equipamentos-app/`
   - **Redirect URLs:**
     - `http://127.0.0.1:8765/**`
     - `http://localhost:8765/**`
     - `https://carloscastro1979.github.io/delta-foods-equipamentos-app/**`

## Cadastro 1.ª vez (sem stress)
1. Pessoa abre a app → põe o email da lista → **Enviar código**.
2. Abre o Outlook, copia os **6 dígitos**, escreve na app → **Entrar**.
3. Home → ao abrir um canal, cria PIN de 4 dígitos (uma vez).
4. Se vários entrarem ao mesmo tempo: **não spammar Reenviar** (limite do projecto).

## Emails a confirmar
- Fernando / Marcelo: placeholders `@deltafoodsbrasil.com.br` — actualizar se o email real for outro.
- Novos colegas: `UTILIZADOR_EMAILS` **e** SQL `delta_equipa` (Fase 2).

## Teste manual
1. App → email → código → home com o nome certo.
2. Abrir canal → criar PIN.
3. Mudar → limpa Auth + PIN → volta ao email.
4. Dados / vendas continuam a ler com JWT.
