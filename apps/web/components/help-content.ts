/**
 * Ajuda de cada área, em linguagem simples. Usada no Guia rápido (/ajuda)
 * e no quadro "Como funciona" no topo de cada tela.
 */
export interface HelpEntry {
  /** Uma frase: para que serve */
  summary: string;
  /** Passo a passo curto (3 a 4 itens) */
  steps: string[];
}

export const HELP: Record<string, HelpEntry> = {
  "/dashboard": {
    summary: "O resumo do dia: quem está esperando, como está o tempo de resposta e o que vem pela frente.",
    steps: [
      "Confira “Aguardando atendente”: são clientes sem ninguém responsável.",
      "Use “Nova ação” para os atalhos mais comuns.",
      "No começo, siga o quadro “Primeiros passos” até completar.",
    ],
  },
  "/atendimento": {
    summary: "Todas as conversas do WhatsApp deste sistema, com a fila de quem está esperando.",
    steps: [
      "Abra uma conversa da fila e clique em “Assumir” para ficar responsável por ela.",
      "Digite / no campo de mensagem para usar uma resposta rápida.",
      "Use nota interna para combinar algo com a equipe: o cliente não vê.",
      "Ao terminar, clique em “Resolver”: o cliente recebe a mensagem de encerramento com o protocolo.",
    ],
  },
  "/contatos": {
    summary: "Todas as pessoas que já falaram com este número. O contato é criado sozinho na primeira mensagem.",
    steps: [
      "Busque por nome ou parte do telefone.",
      "Clique em “Conversar” para mandar uma mensagem e abrir o atendimento com a pessoa.",
      "Etiquetas e consentimento são editados no painel do contato, ao lado da conversa.",
      "“Descadastrado” é quem pediu para não receber mensagens automáticas: campanhas pulam essa pessoa.",
    ],
  },
  "/respostas-rapidas": {
    summary: "Textos prontos que a equipe insere no chat em segundos, sempre com a mesma qualidade.",
    steps: [
      "Crie a resposta com um atalho curto, por exemplo: boleto.",
      "No chat, digite /boleto e escolha a resposta.",
      "Use {{primeiro_nome}}, {{protocolo}} e {{sistema}}: são trocados pelos dados reais do cliente.",
    ],
  },
  "/automacoes": {
    summary: "O que o WhatsApp responde sozinho: boas-vindas, ausência (fora do horário) e encerramento.",
    steps: [
      "Escreva a boas-vindas: o cliente recebe na hora, com o número do protocolo.",
      "Ajuste a mensagem de ausência: vai para quem chamar fora do horário de atendimento.",
      "Revise a mensagem de encerramento, enviada quando a conversa é resolvida.",
    ],
  },
  "/menu-leads": {
    summary: "Um robô de opções numeradas que conversa com quem responde a uma campanha (os leads, ou interessados).",
    steps: [
      "Cada menu tem uma pergunta e até 9 opções numeradas: o lead responde com o número.",
      "Cada opção pode responder um texto, abrir outro menu, chamar o analista de plantão ou descadastrar o lead.",
      "Use a prévia ao lado para simular a conversa antes de salvar.",
      "Quebra-robô: se o WhatsApp do lead responder sozinho, o sistema pede uma vez para falar com o responsável. Quando uma pessoa responder, o plantão é avisado.",
    ],
  },
  "/horarios": {
    summary: "Quando a equipe atende. Fora deste horário, o cliente recebe a mensagem de ausência.",
    steps: [
      "Ligue os dias de atendimento e ajuste abertura e fechamento.",
      "Se houver, informe a pausa de almoço.",
      "Cadastre feriados e folgas do sistema: nesses dias vale a mensagem de ausência.",
    ],
  },
  "/plantao": {
    summary: "Avisa um analista no WhatsApp quando o robô não resolve ou o cliente pede um especialista.",
    steps: [
      "Cadastre os analistas com o número de WhatsApp de cada um.",
      "Os avisos seguem em rodízio, na ordem da lista.",
      "Use o botão de aviso de teste, ao lado de cada analista, para confirmar que a mensagem chega.",
    ],
  },
  "/campanhas": {
    summary: "Envio de uma mensagem para muitos contatos, em lotes e com intervalo seguro para evitar bloqueio.",
    steps: [
      "Clique em “Nova campanha” e envie a planilha com os contatos.",
      "Escreva a mensagem e escolha data e hora de início.",
      "Acompanhe a fila: os lotes saem um de cada vez, com intervalo entre envios.",
      "Só recebe quem não pediu para sair (quem responde SAIR é removido sozinho).",
      "Ninguém é abordado duas vezes: o lead é pulado se o número já recebeu outra campanha ou já conversou com vocês, ou se a mesma empresa já foi contatada por outro número. O motivo aparece na lista do lote.",
    ],
  },
  "/publicacoes": {
    summary: "O calendário de conteúdo: monte fotos, vídeos, legendas e hashtags, e baixe ou publique nas redes.",
    steps: [
      "Em “Horários”, defina quando você posta: cada horário vazio aparece com um X. Clique nele, ou em um dia, para criar.",
      "Sem rede conectada, ele fica salvo como rascunho para baixar e postar depois.",
      "Arraste para mudar de dia; use o ícone de cópia para duplicar.",
      "Com uma rede conectada em Canais, agende e a postagem sai sozinha.",
      "Postou por fora? Confirme a programação e depois a conclusão: todos veem o que já foi feito e por quem.",
      "Use “Sistemas no calendário” para ver vários sistemas juntos, cada um com sua cor.",
    ],
  },
  "/relatorios": {
    summary: "Como está o atendimento no período: volume, tempos de resposta e resultado por atendente.",
    steps: [
      "Escolha o período: 7, 30 ou 90 dias.",
      "Compare conversas abertas e resolvidas por dia.",
      "Acompanhe o tempo da 1ª resposta: é o que o cliente mais sente.",
    ],
  },
  "/canais": {
    summary: "O número de WhatsApp do atendimento e as redes sociais usadas em Publicações.",
    steps: [
      "Clique em conectar e leia o QR Code com o WhatsApp do celular do atendimento.",
      "Se preferir, use o código de pareamento no lugar do QR Code.",
      "Conecte Instagram, Facebook ou TikTok para publicar direto do calendário.",
    ],
  },
  "/equipe": {
    summary: "Quem acessa este sistema e o que cada pessoa pode fazer.",
    steps: [
      "Adicione pelo e-mail. Se a pessoa ainda não tem conta, defina uma senha provisória e passe para ela.",
      "Atendente: atende conversas. Supervisor: também configura automações, campanhas e publicações. Administrador: tudo, inclusive canais e equipe.",
      "Remova o acesso de quem sair da equipe.",
    ],
  },
  "/sistemas": {
    summary: "Cada sistema (Bookweb, Promoforia…) tem número, horários, mensagens e equipe próprios.",
    steps: [
      "Escolha o sistema para trabalhar: todas as telas passam a mostrar os dados dele.",
      "Troque a qualquer momento pelo seletor no topo do menu.",
    ],
  },
  "/privacidade-dados": {
    summary: "Ferramentas da LGPD: pedidos dos titulares, exportação, anonimização e prazo de guarda dos dados.",
    steps: [
      "Registre o pedido do titular (acesso, correção, exclusão…) e acompanhe o prazo.",
      "Exporte os dados de um contato quando ele pedir uma cópia.",
      "Anonimize quando ele pedir exclusão: o histórico fica, sem dados pessoais.",
    ],
  },
  "/configuracoes": {
    summary: "Seus dados de acesso, as notificações no celular e o app instalado.",
    steps: [
      "Ative “Notificações no celular” em cada aparelho que você usa: o aviso chega como no WhatsApp, mesmo com o app fechado.",
      "Atualize seu nome: é ele que a equipe vê nas conversas.",
      "Troque a senha quando precisar (mínimo de 10 caracteres, com letras e números).",
      "Para alternar entre tema claro e escuro, use o ícone de sol no topo da tela.",
    ],
  },
};
