# Auth — email + código de acesso (sem email OTP)

## Porque mudámos
No plano free o Supabase só envia **~2 emails Auth por hora**. Com a equipa toda (12+) no mesmo dia o OTP por email bloqueia.  
Solução: cada pessoa recebe um **código de acesso** da direcção (password Auth). Sem email. Depois cria o **PIN** de 4 dígitos na 1.ª abertura de um canal.

## Fluxo na app
1. Email da equipa + código de acesso → **Entrar**
2. Home com o nome certo (mapa `UTILIZADOR_EMAILS`)
3. Ao abrir um canal → criar PIN (só 1.ª vez)
4. Dias seguintes: email + código (ou sessão guardada) + PIN

JWT Auth continua; RLS Fase 2 (`delta_equipa`) mantém-se.

## Obrigatório no Supabase (menu PT)

### A. Ligar password
1. **Autenticação** → **CONFIGURAÇÃO** → **Entrar / Fornecedores**
2. **Email** ligado
3. Confirma que login com **palavra-passe** / password está permitido

### B. Criar cada utilizador (uma vez)
1. **Autenticação** → **GERENCIAR** → **Usuários**
2. **Adicionar usuário** (ou equivalente)
3. Email = o da lista; Password = o código `DF-XXXX-XXXX` que a direcção gerou
4. Marca **confirmação automática** / Auto Confirm (para não pedir email)
5. **Criar**
6. Se o email **já existir** (tentativas OTP antigas): abre o utilizador → **enviar password** / **actualizar password** com o mesmo código

Repete para cada pessoa. Sem isto a app responde «email ou código incorrecto».

### C. URLs (manter)
**Configuração de URL**:
- Site: `https://carloscastro1979.github.io/delta-foods-equipamentos-app/`
- Redirects: localhost:8765 e Pages `/**`

## Novos colegas
1. Acrescentar email em `UTILIZADOR_EMAILS` + login-select
2. SQL `delta_equipa` (Fase 2)
3. Criar utilizador Auth com código novo
4. Enviar-lhe o código por WhatsApp/SMS (não pelo GitHub)

## Teste
1. App → email + código → Entrar
2. Abrir canal → criar PIN
3. Mudar → voltar a entrar com o mesmo código
