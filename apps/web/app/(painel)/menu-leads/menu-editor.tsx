"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Bot, Plus, RotateCcw, Trash2, UserRound } from "lucide-react";
import { MENU_ACTIONS, optionKeys, renderMenu, renderTemplate, type LeadMenuConfig, type Menu, type MenuOption } from "@webagent/shared";
import { saveLeadMenu } from "@/app/actions/lead-menu";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const MENU_NAMES: Record<string, string> = { inicio: "Início", interesse: "Interesse" };
const menuName = (id: string) => MENU_NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1);

/** Texto com *negrito* do WhatsApp para a prévia. */
function WaText({ text }: { text: string }) {
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return (
    <>
      {parts.map((p, i) => (p.startsWith("*") && p.endsWith("*") && p.length > 2 ? <b key={i}>{p.slice(1, -1)}</b> : <span key={i}>{p}</span>))}
    </>
  );
}

export function MenuEditor({ initial, systemName }: { initial: LeadMenuConfig; systemName: string }) {
  const [cfg, setCfg] = useState<LeadMenuConfig>(initial);
  const [current, setCurrent] = useState(initial.start);
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(cfg) !== JSON.stringify(initial);
  const vars = { sistema: systemName, primeiro_nome: "Marina", nome: "Marina" };
  const menu = cfg.menus[current];
  const menuIds = Object.keys(cfg.menus);

  function setMenu(id: string, m: Menu) {
    setCfg({ ...cfg, menus: { ...cfg.menus, [id]: m } });
  }
  function setOption(i: number, patch: Partial<MenuOption>) {
    if (!menu) return;
    setMenu(current, { ...menu, options: menu.options.map((o, j) => (j === i ? { ...o, ...patch } : o)) });
  }
  function moveOption(i: number, dir: -1 | 1) {
    if (!menu) return;
    const opts = [...menu.options];
    const j = i + dir;
    if (j < 0 || j >= opts.length) return;
    [opts[i], opts[j]] = [opts[j]!, opts[i]!];
    setMenu(current, { ...menu, options: opts });
  }
  function addMenu() {
    let n = 1;
    while (cfg.menus[`menu-${n}`]) n++;
    const id = `menu-${n}`;
    setCfg({ ...cfg, menus: { ...cfg.menus, [id]: { prompt: "O que prefere?", options: [{ label: "Voltar ao início", action: "goto", next: cfg.start, key: "0" }] } } });
    setCurrent(id);
  }
  function removeMenu(id: string) {
    if (id === cfg.start) return;
    const { [id]: _, ...rest } = cfg.menus;
    setCfg({ ...cfg, menus: rest });
    setCurrent(cfg.start);
  }

  return (
    <div className="grid items-start gap-4 *:min-w-0 xl:grid-cols-[1.4fr_1fr]">
      <div className="flex flex-col gap-4">
        <Card className="flex flex-wrap items-center gap-4 p-5">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Robô ativo nas campanhas de leads</p>
            <p className="text-[13px] text-muted">O menu vai no fim da primeira mensagem. Quem pede um especialista ou responde algo fora do menu vai para a Fila.</p>
          </div>
          <Switch id="menu-on" label="Robô ativo" checked={cfg.enabled} onChange={(v) => setCfg({ ...cfg, enabled: v })} />
        </Card>

        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3" role="tablist" aria-label="Menus">
            {menuIds.map((id) => (
              <button key={id} role="tab" aria-selected={current === id} onClick={() => setCurrent(id)} className={cn("rounded-lg px-3 py-1.5 text-[13px] font-semibold", current === id ? "bg-primary/12 text-primary" : "text-muted hover:text-fg")}>
                {menuName(id)}
                {id === cfg.start && <span className="ml-1.5 text-[10px] font-normal opacity-70">inicial</span>}
              </button>
            ))}
            <Button size="sm" variant="ghost" onClick={addMenu} disabled={menuIds.length >= 6}>
              <Plus className="size-4" /> Novo menu
            </Button>
          </div>

          {menu && (
            <div className="flex flex-col gap-4 p-5">
              <Field label="Pergunta do menu" htmlFor="m-prompt">
                <Input id="m-prompt" value={menu.prompt} onChange={(e) => setMenu(current, { ...menu, prompt: e.target.value })} maxLength={300} />
              </Field>

              <ol className="flex flex-col gap-3">
                {menu.options.map((o, i) => {
                  const key = optionKeys(menu)[i];
                  return (
                    <li key={i} className="rounded-xl border border-line bg-bg p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/15 font-display font-extrabold text-primary">{key}</span>
                        <Input aria-label={`Texto da opção ${key}`} value={o.label} onChange={(e) => setOption(i, { label: e.target.value })} maxLength={60} className="h-9 min-w-0 flex-1" />
                        <div className="flex">
                          <button onClick={() => moveOption(i, -1)} disabled={i === 0} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2 disabled:opacity-30" aria-label="Subir opção"><ArrowUp className="size-4" /></button>
                          <button onClick={() => moveOption(i, 1)} disabled={i === menu.options.length - 1} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2 disabled:opacity-30" aria-label="Descer opção"><ArrowDown className="size-4" /></button>
                          <button onClick={() => setMenu(current, { ...menu, options: menu.options.filter((_, j) => j !== i) })} disabled={menu.options.length <= 1} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-danger disabled:opacity-30" aria-label="Remover opção"><Trash2 className="size-4" /></button>
                        </div>
                      </div>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <Field label="Quando escolher" htmlFor={`act-${i}`}>
                          <select id={`act-${i}`} value={o.action} onChange={(e) => setOption(i, { action: e.target.value as MenuOption["action"], next: e.target.value === "goto" ? (o.next ?? cfg.start) : o.next })} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm focus:border-primary focus:outline-none">
                            {MENU_ACTIONS.map((a) => (
                              <option key={a.id} value={a.id}>{a.label}</option>
                            ))}
                          </select>
                        </Field>
                        {(o.action === "reply" || o.action === "goto") && (
                          <Field label="Depois mostrar" htmlFor={`next-${i}`}>
                            <select id={`next-${i}`} value={o.next ?? ""} onChange={(e) => setOption(i, { next: e.target.value || null })} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm focus:border-primary focus:outline-none">
                              {o.action === "reply" && <option value="">Nada (robô encerra e aguarda)</option>}
                              {menuIds.map((id) => (
                                <option key={id} value={id}>Menu {menuName(id)}</option>
                              ))}
                            </select>
                          </Field>
                        )}
                      </div>
                      {o.action !== "goto" && (
                        <div className="mt-3">
                          <Field label="Resposta enviada" htmlFor={`txt-${i}`} hint="Use *asteriscos* para negrito e {{sistema}} / {{primeiro_nome}} como variáveis.">
                            <Textarea id={`txt-${i}`} value={o.text ?? ""} onChange={(e) => setOption(i, { text: e.target.value })} rows={4} maxLength={1500} />
                          </Field>
                        </div>
                      )}
                      <label className="mt-2 flex items-center gap-2 text-xs text-muted">
                        <input type="checkbox" checked={o.key === "0"} onChange={(e) => setOption(i, { key: e.target.checked ? "0" : undefined })} className="accent-[var(--primary)]" />
                        Usar o número 0 (ex.: “Voltar ao início”)
                      </label>
                    </li>
                  );
                })}
              </ol>

              <div className="flex flex-wrap justify-between gap-2">
                <Button size="sm" variant="secondary" disabled={menu.options.length >= 9} onClick={() => setMenu(current, { ...menu, options: [...menu.options, { label: "Nova opção", action: "reply", text: "", next: null }] })}>
                  <Plus className="size-4" /> Adicionar opção
                </Button>
                {current !== cfg.start && (
                  <Button size="sm" variant="ghost" onClick={() => removeMenu(current)}>
                    <Trash2 className="size-4" /> Excluir este menu
                  </Button>
                )}
              </div>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Quando o lead responde fora do menu" />
          <div className="flex flex-col gap-4 p-5">
            <Field
              label={cfg.max_fallbacks === 0 ? "Mensagem ao passar para o analista de plantão" : `Depois de ${cfg.max_fallbacks} tentativa(s), passa para o plantão com`}
              htmlFor="fbh"
              hint="Quem estiver na vez em Plantão recebe um aviso no WhatsApp com o nome e o telefone do lead."
            >
              <Textarea id="fbh" value={cfg.fallback_handoff} onChange={(e) => setCfg({ ...cfg, fallback_handoff: e.target.value })} rows={2} maxLength={500} />
            </Field>
            <Field label="Pedir o número de novo antes de chamar o plantão" htmlFor="fbn" hint="0 = recomendado: passa direto para o analista. Áudio, foto ou vídeo sempre vão direto.">
              <Input id="fbn" type="number" min={0} max={5} value={cfg.max_fallbacks} onChange={(e) => setCfg({ ...cfg, max_fallbacks: Math.max(0, Math.min(5, Number(e.target.value) || 0)) })} className="w-24" />
            </Field>
            {cfg.max_fallbacks > 0 && (
              <Field label="Mensagem pedindo o número" htmlFor="fb">
                <Textarea id="fb" value={cfg.fallback} onChange={(e) => setCfg({ ...cfg, fallback: e.target.value })} rows={2} maxLength={500} />
              </Field>
            )}
          </div>
        </Card>
      </div>

      <div className="flex flex-col gap-4 xl:sticky xl:top-20">
        <Simulator cfg={cfg} vars={vars} systemName={systemName} />
        <div className="flex justify-end gap-2">
          {dirty && <span className="mr-auto self-center text-xs text-gold">Alterações não salvas</span>}
          <Button variant="ghost" disabled={!dirty || pending} onClick={() => setCfg(initial)}>
            Descartar
          </Button>
          <Button
            disabled={!dirty}
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await saveLeadMenu(cfg);
                if (r.ok) toast.success("Menu salvo. Vale para as próximas mensagens.");
                else toast.error(r.error);
              })
            }
          >
            Salvar menu
          </Button>
        </div>
      </div>
    </div>
  );
}

interface Bubble {
  from: "bot" | "lead";
  text: string;
}

/** Simula a conversa: clique nas opções como se fosse o lead. */
function Simulator({ cfg, vars, systemName }: { cfg: LeadMenuConfig; vars: Record<string, string>; systemName: string }) {
  const startMenu = cfg.menus[cfg.start];
  const opener = `Olá! Tudo bem? 👋\nSou da *WebCash*, criadora do *${systemName}*… (mensagem da campanha)`;
  const initialChat = useMemo<Bubble[]>(() => [{ from: "bot", text: startMenu ? `${opener}\n\n${renderMenu(startMenu, vars)}` : opener }], [startMenu, opener, vars]);
  const [chat, setChat] = useState<Bubble[] | null>(null);
  const [menuId, setMenuId] = useState<string | null>(cfg.start);
  const messages = chat ?? initialChat;
  const menu = menuId ? cfg.menus[menuId] : undefined;
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  function choose(i: number) {
    if (!menu) return;
    const o = menu.options[i]!;
    const key = optionKeys(menu)[i]!;
    const text = renderTemplate(o.text ?? "", vars);
    const next = (o.action === "reply" || o.action === "goto") && o.next && cfg.menus[o.next] ? o.next : null;
    const reply = next ? [text, renderMenu(cfg.menus[next]!, vars)].filter(Boolean).join("\n\n") : text;
    const status = o.action === "handoff" ? "→ analista de plantão é avisado no WhatsApp" : o.action === "optout" ? "→ contato descadastrado e conversa encerrada" : !next ? "→ robô encerra e aguarda" : null;
    setChat([...messages, { from: "lead", text: key }, ...(reply ? [{ from: "bot" as const, text: reply }] : []), ...(status ? [{ from: "bot" as const, text: `__${status}` }] : [])]);
    setMenuId(next);
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between bg-sidebar px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <Bot className="size-4 text-neon" aria-hidden />
          <span className="text-sm font-semibold">Simulador da conversa</span>
        </div>
        <button onClick={() => { setChat(null); setMenuId(cfg.start); }} className="inline-flex items-center gap-1 text-xs text-white/70 hover:text-white">
          <RotateCcw className="size-3.5" /> Recomeçar
        </button>
      </div>
      <div ref={scroller} className="grid-bg flex max-h-[520px] min-h-72 flex-col gap-2 overflow-y-auto bg-bg p-4" aria-live="polite">
        {messages.map((b, i) =>
          b.text.startsWith("__") ? (
            <p key={i} className="self-center rounded-full bg-surface px-3 py-1 text-[11px] text-muted">{b.text.slice(2)}</p>
          ) : (
            <div key={i} className={cn("max-w-[88%] rounded-xl px-3 py-2 text-[13px] whitespace-pre-wrap", b.from === "bot" ? "self-end rounded-tr-sm bg-[var(--bubble-out)]" : "self-start rounded-tl-sm border border-line bg-[var(--bubble-in)]")}>
              {b.from === "lead" && <UserRound className="mr-1 inline size-3.5 text-muted" aria-hidden />}
              <WaText text={b.text} />
            </div>
          ),
        )}
      </div>
      <div className="flex flex-wrap gap-1.5 border-t border-line p-3">
        {menu ? (
          menu.options.map((o, i) => (
            <button key={i} onClick={() => choose(i)} className="rounded-full border border-primary/40 bg-primary/8 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/15">
              {optionKeys(menu)[i]} · {renderTemplate(o.label, vars)}
            </button>
          ))
        ) : (
          <p className="text-xs text-muted">Fim do fluxo automático. Clique em Recomeçar para testar outro caminho.</p>
        )}
      </div>
    </Card>
  );
}
