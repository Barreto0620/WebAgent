#!/usr/bin/env bash
# =====================================================================
# WebAgent · Atualiza a VPS e liga as notificações no celular (Web Push)
#
# Rode na VPS (hPanel → Terminal), como root:
#   curl -fsSL https://raw.githubusercontent.com/Barreto0620/WebAgent/main/infra/scripts/ativar-notificacoes.sh | bash
#
# O que faz, nesta ordem (para no primeiro erro):
#   1. backup do .env e do docker-compose.yml (com data e hora);
#   2. baixa o docker-compose.yml atualizado da main;
#   3. baixa as imagens novas (painel e API);
#   4. gera as chaves VAPID NA PRÓPRIA VPS, só se ainda não existirem
#      (a chave privada nunca sai do servidor; rodar de novo não troca as chaves);
#   5. recria só os containers do WebAgent (Bookweb e Evolution do Bookweb não são tocados);
#   6. confere saúde da API e se o push ficou ligado.
# =====================================================================
set -Eeuo pipefail

DIR="${WEBAGENT_DIR:-/docker/webagent}"
COMPOSE_URL="https://raw.githubusercontent.com/Barreto0620/WebAgent/main/infra/docker-compose.yml"
STAMP="$(date +%Y%m%d-%H%M%S)"

ok()   { printf '\033[32m✔ %s\033[0m\n' "$*"; }
info() { printf '\033[36m→ %s\033[0m\n' "$*"; }
fail() { printf '\033[31m✘ %s\033[0m\n' "$*" >&2; exit 1; }
trap 'fail "Parou na linha $LINENO. Nada além do que já foi mostrado foi alterado; backups em $DIR/*.bak-$STAMP"' ERR

[ -d "$DIR" ] || fail "Pasta $DIR não encontrada."
[ -f "$DIR/.env" ] || fail "Arquivo $DIR/.env não encontrado."
command -v docker >/dev/null || fail "Docker não encontrado."
cd "$DIR"

info "1/6 Backup"
cp -p .env ".env.bak-$STAMP"
cp -p docker-compose.yml "docker-compose.yml.bak-$STAMP"
ok "Backups: .env.bak-$STAMP e docker-compose.yml.bak-$STAMP"

info "2/6 docker-compose.yml atualizado"
curl -fsSL "$COMPOSE_URL" -o docker-compose.yml.new
grep -q "VAPID_PRIVATE_KEY" docker-compose.yml.new || fail "O compose da main ainda não tem as notificações. Faça o merge do PR antes."
mv docker-compose.yml.new docker-compose.yml
docker compose config -q || fail "docker-compose.yml inválido (o backup está em docker-compose.yml.bak-$STAMP)."
ok "Compose válido"

info "3/6 Baixando imagens novas"
docker compose pull webagent-web webagent-api
ok "Imagens atualizadas"

info "4/6 Chaves das notificações (VAPID)"
if grep -Eq '^VAPID_PRIVATE_KEY=.{20,}' .env && grep -Eq '^VAPID_PUBLIC_KEY=.{40,}' .env; then
  ok "Chaves já existem: mantidas (trocar desligaria os aparelhos já ativados)"
else
  TAG="$(grep -E '^WEBAGENT_TAG=' .env | tail -1 | cut -d= -f2- | tr -d '\r"' || true)"
  API_IMAGE="ghcr.io/barreto0620/webagent-api:${TAG:-latest}"
  KEYS="$(docker run --rm --entrypoint node "$API_IMAGE" -e 'const k=require("web-push").generateVAPIDKeys();process.stdout.write(k.publicKey+" "+k.privateKey)')"
  PUB="${KEYS%% *}"; PRIV="${KEYS##* }"
  [ "${#PUB}" -ge 80 ] && [ "${#PRIV}" -ge 40 ] || fail "Não foi possível gerar as chaves."
  sed -i '/^VAPID_PUBLIC_KEY=/d;/^VAPID_PRIVATE_KEY=/d' .env
  printf '\n# Notificações no celular (geradas em %s; não troque)\nVAPID_PUBLIC_KEY=%s\nVAPID_PRIVATE_KEY=%s\n' "$STAMP" "$PUB" "$PRIV" >> .env
  unset KEYS PRIV
  ok "Chaves geradas e gravadas no .env"
fi
chmod 600 .env

info "5/6 Recriando os containers do WebAgent"
docker compose up -d
ok "Containers no ar"

info "6/6 Verificação"
for i in $(seq 1 30); do
  if docker exec webagent_api wget -qO- http://127.0.0.1:3001/health >/dev/null 2>&1; then break; fi
  [ "$i" -eq 30 ] && fail "A API não respondeu em 60 s. Veja: docker logs --tail 80 webagent_api"
  sleep 2
done
ok "API saudável"
if grep -q "Notificações no celular desligadas" <<<"$(docker logs --since 3m webagent_api 2>&1)"; then
  fail "A API subiu sem as chaves VAPID. Confira o .env."
fi
ok "Notificações no celular ligadas na API"
docker exec webagent_web sh -c 'test -n "$VAPID_PUBLIC_KEY"' || fail "O painel não recebeu VAPID_PUBLIC_KEY."
ok "Painel com a chave pública"
docker compose ps
printf '\n\033[32mPronto.\033[0m Em cada celular: abra o WebAgent → Configurações → Notificações no celular → ative e toque em "Enviar notificação de teste".\n'
printf 'iPhone: antes, no Safari, Compartilhar → Adicionar à Tela de Início.\n'
