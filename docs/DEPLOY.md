# Deploy na VPS (Hostinger)

A VPS já roda os projetos `bookweb` e `evolution`. O WebAgent sobe como um **terceiro projeto**, sem tocar nos outros. A única alteração compartilhada é **acrescentar um bloco** no Caddyfile e recarregar o Caddy (recarga sem reinício: o Bookweb não cai).

## 1. Pré-requisitos

1. Subdomínio `webagent.bookweb.tech` com registro **A** apontando para `187.53.103.70` (já criado).
2. Imagens publicadas no GHCR pelo workflow `.github/workflows/images.yml` (roda a cada push na `main`).
3. Chave secreta do Supabase (Settings → API Keys → `sb_secret_...`).

## 2. Terminal da VPS (hPanel → VPS → Terminal do navegador)

Baixe o compose:

```bash
mkdir -p /docker/webagent && cd /docker/webagent && curl -fsSLo docker-compose.yml https://raw.githubusercontent.com/Barreto0620/WebAgent/main/infra/docker-compose.yml
```

Crie o `.env` com segredos gerados na própria VPS:

```bash
cd /docker/webagent && printf '%s\n' "SUPABASE_URL=https://rgbwengbshwtxjlctpip.supabase.co" "SUPABASE_SERVICE_ROLE_KEY=COLE_AQUI" "EVOLUTION_API_KEY=$(openssl rand -hex 32)" "EVOLUTION_DB_PASSWORD=$(openssl rand -hex 24)" "WEBHOOK_SECRET=$(openssl rand -hex 32)" "HEARTBEAT_INTERVAL_HOURS=24" "SEND_MIN_INTERVAL_MS=1200" "WEBAGENT_TAG=latest" > .env && chmod 600 .env
```

Abra o arquivo e troque `COLE_AQUI` pela chave secreta do Supabase:

```bash
nano /docker/webagent/.env
```

Se as imagens no GHCR forem privadas, faça login uma vez (token do GitHub com permissão `read:packages`):

```bash
docker login ghcr.io -u Barreto0620
```

Suba o projeto:

```bash
cd /docker/webagent && docker compose pull && docker compose up -d && docker compose ps
```

## 3. Publicar no domínio (Caddy existente)

Backup do Caddyfile:

```bash
cp /opt/evolution/Caddyfile /opt/evolution/Caddyfile.bak-$(date +%F)
```

Acrescente o bloco do WebAgent no final:

```bash
curl -fsSL https://raw.githubusercontent.com/Barreto0620/WebAgent/main/infra/caddy/webagent.caddy >> /opt/evolution/Caddyfile
```

Valide antes de aplicar:

```bash
docker exec evolution_caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
```

Só se a validação disser `Valid configuration`, aplique:

```bash
docker exec evolution_caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

Se a validação falhar, restaure o backup e não rode o `reload`:

```bash
cp /opt/evolution/Caddyfile.bak-$(date +%F) /opt/evolution/Caddyfile
```

O certificado HTTPS é emitido sozinho pelo Caddy quando o DNS já aponta para a VPS.

## 4. Primeiro acesso

1. Supabase → Authentication → Users → **Add user** (marque *Auto Confirm User*). O **primeiro usuário vira administrador da plataforma**.
2. Supabase → Authentication → Sign In / Providers → desligue **Allow new users to sign up** (só administradores criam contas).
3. Supabase → Authentication → URL Configuration → Site URL `https://webagent.bookweb.tech` e Redirect URL `https://webagent.bookweb.tech/auth/callback`.
4. Entre no painel → **Canais** → crie o canal e conecte o número por QR Code ou código de pareamento.

## 5. Notificações no celular (PWA)

O painel pode ser instalado como aplicativo (Android, iPhone e computador) e avisa no celular, como o WhatsApp, quando:

- chega mensagem numa conversa atribuída à pessoa;
- chega mensagem na **Fila** (sem atendente): analistas ativos no **Plantão** (com conta vinculada) e quem deixou “Minhas conversas + Fila”;
- o robô passa um lead para humano ou alguém transfere a conversa.

Configuração automática (recomendada), no Terminal da VPS, depois do merge na `main` e do workflow de imagens concluído:

```bash
curl -fsSL https://raw.githubusercontent.com/Barreto0620/WebAgent/main/infra/scripts/ativar-notificacoes.sh | bash
```

O script faz backup, gera as chaves na própria VPS (só na primeira vez), atualiza e confere tudo. Passo a passo manual equivalente:

1. Aplique a migração `supabase/migrations/20261217000100_web_push.sql` no Supabase (SQL Editor ou `supabase db push`).
2. Gere as chaves (em qualquer computador com Node):

   ```bash
   npx web-push generate-vapid-keys
   ```

3. Cole no `.env` da VPS `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` (a privada nunca sai do servidor) e rode `docker compose up -d`.
4. Cada pessoa abre **Configurações → Notificações no celular** em cada aparelho e ativa. No **iPhone** (iOS 16.4+), antes instale pelo Safari: Compartilhar → *Adicionar à Tela de Início* — a Apple só libera notificações para o app instalado.

> Não troque as chaves depois: os aparelhos já ativados param de receber até a pessoa reativar.
> O conteúdo do aviso vai cifrado de ponta a ponta até o aparelho (padrão Web Push); o serviço de push do Google/Apple/Mozilla não consegue lê-lo.

## Atualizar

```bash
cd /docker/webagent && docker compose pull && docker compose up -d
```

## Verificar

```bash
cd /docker/webagent && docker compose ps
```

```bash
docker exec webagent_api wget -qO- http://127.0.0.1:3001/health/deep
```

```bash
docker logs --tail 50 webagent_api
```

## Reverter

Parar o WebAgent (os dados ficam nos volumes):

```bash
cd /docker/webagent && docker compose down
```

Remover o bloco do Caddy restaurando o backup:

```bash
cp /opt/evolution/Caddyfile.bak-AAAA-MM-DD /opt/evolution/Caddyfile && docker exec evolution_caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

## Piloto: dono do lead (dados abertos da Receita)

Programa avulso: cruza os leads já importados com o cadastro público do CNPJ e mede quantos donos conseguimos identificar. **Não envia mensagens e não grava nada no banco.** Roda num container separado (1 núcleo, 512 MB, prioridade baixa), que nunca sobe com `up -d`. Usa até ~2 GB de disco por vez e apaga cada arquivo depois de ler.

1. Atualize o compose (com backup) e as imagens:

```bash
cd /docker/webagent && cp docker-compose.yml docker-compose.yml.bak-$(date +%F) && curl -fsSLo docker-compose.yml https://raw.githubusercontent.com/Barreto0620/WebAgent/main/infra/docker-compose.yml && docker compose pull && docker compose up -d
```

2. Verificação (segundos): acesso à Receita, mês mais recente, tamanhos, disco e cidades dos leads.

```bash
cd /docker/webagent && docker compose run --rm webagent-receita verificar
```

3. Piloto, em segundo plano (de preferência à noite; leva de 1 a 3 horas, conforme a velocidade da Receita):

```bash
cd /docker/webagent && docker compose run -d --name webagent_receita_piloto webagent-receita piloto
```

Acompanhar (Ctrl+C só para de acompanhar; o piloto continua):

```bash
docker logs -f webagent_receita_piloto
```

4. Resultado: o resumo aparece no fim do log. A planilha detalhada (abre no Excel):

```bash
docker cp webagent_receita_piloto:/data/piloto-resultado.csv /root/piloto-resultado.csv
```

5. Limpeza depois de conferir (a planilha tem nomes de sócios, dado pessoal: LGPD):

```bash
docker rm webagent_receita_piloto && docker volume rm webagent_webagent_receita && rm -f /root/piloto-resultado.csv
```

Se a Receita mudar o endereço, rode com `-e RECEITA_URL=<novo endereço>`; para um mês específico, `-e RECEITA_MES=2026-11`.
