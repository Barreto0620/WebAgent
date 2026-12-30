"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarDays, Camera, CheckCircle2, Download, Globe, ImagePlus, Info, Loader2, Music2, Trash2, TriangleAlert, X } from "lucide-react";
import { buildCaption, freePostingTimes, NETWORK_RULES, normalizeHashtag, validateForNetwork, type PostMedia, type SocialProvider } from "@webagent/shared";
import { getBrowserClient } from "@/lib/supabase/client";
import { saveDraft, schedulePost } from "@/app/actions/posts";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { SlotChoices } from "@/lib/posting-slots";
import { ContentDownloads, downloadOne } from "./content-downloads";
import { downloadBaseName, localInputToIso } from "./shared";

export interface ComposerAccount {
  id: string;
  provider: SocialProvider;
  name: string;
  avatar_url: string | null;
  status: string;
}

const ICON = { instagram: Camera, facebook: Globe, tiktok: Music2 };
// Limite de upload do Supabase no plano gratuito (por arquivo)
const MAX_BYTES = 50 * 1024 * 1024;
const ACCEPT = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime"];

interface LocalMedia extends PostMedia {
  preview?: string;
}

const longDate = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "2-digit", month: "long", timeZone: "UTC" });

export function Composer({
  systemId,
  postId,
  timezone,
  initial,
  accounts,
  slotChoices,
}: {
  systemId: string;
  postId: string;
  /** Fuso do sistema: a data planejada é lida e gravada nele. */
  timezone: string;
  /** plannedAt: valor de datetime-local (AAAA-MM-DDTHH:mm) no fuso do sistema, ou "". */
  initial: { caption: string; hashtags: string[]; media: PostMedia[]; accountIds: string[]; plannedAt: string };
  accounts: ComposerAccount[];
  /** Horários fixos do sistema, para escolher com um clique (null = não configurados) */
  slotChoices: SlotChoices | null;
}) {
  const supabase = getBrowserClient();
  const router = useRouter();
  const [caption, setCaption] = useState(initial.caption);
  const [hashtags, setHashtags] = useState<string[]>(initial.hashtags);
  const [tagInput, setTagInput] = useState("");
  const [media, setMedia] = useState<LocalMedia[]>(initial.media);
  const [uploading, setUploading] = useState(0);
  const [selected, setSelected] = useState<string[]>(initial.accountIds);
  const [when, setWhen] = useState<"now" | "later">("later");
  const [scheduledAt, setScheduledAt] = useState(initial.plannedAt);
  const [drag, setDrag] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const providers = useMemo(() => [...new Set(accounts.filter((a) => selected.includes(a.id)).map((a) => a.provider))], [accounts, selected]);
  const errors = useMemo(() => providers.flatMap((p) => validateForNetwork(p, caption, hashtags, media)), [providers, caption, hashtags, media]);
  const full = buildCaption(caption, hashtags);
  const tightest = providers.length ? Math.min(...providers.map((p) => NETWORK_RULES[p].captionMax)) : 2200;
  const plannedIso = scheduledAt ? localInputToIso(scheduledAt, timezone) : null;
  const inPast = Boolean(plannedIso && Date.parse(plannedIso) < Date.now() - 60_000);
  const activeAccounts = accounts.filter((a) => a.status === "active");
  const base = downloadBaseName(scheduledAt, caption);

  function addTags(raw: string) {
    const parts = raw.split(/[\s,]+/).map(normalizeHashtag).filter(Boolean);
    if (parts.length) setHashtags((h) => [...new Set([...h, ...parts])].slice(0, 60));
    setTagInput("");
  }

  async function upload(files: FileList | File[]) {
    const list = Array.from(files);
    for (const f of list) {
      if (!ACCEPT.includes(f.type)) {
        toast.error(`${f.name}: use JPG, PNG, WEBP, MP4 ou MOV.`);
        continue;
      }
      if (f.size > MAX_BYTES) {
        toast.error(`${f.name}: passa de 50 MB. Comprima o vídeo e tente de novo.`);
        continue;
      }
      if (media.length + 1 > 10) {
        toast.error("No máximo 10 arquivos por publicação.");
        break;
      }
      setUploading((n) => n + 1);
      const ext = f.name.split(".").pop()?.toLowerCase() ?? "bin";
      const path = `${systemId}/${postId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("social").upload(path, f, { contentType: f.type, upsert: false });
      setUploading((n) => n - 1);
      if (error) {
        toast.error(`${f.name}: não foi possível enviar (${error.message}).`);
        continue;
      }
      setMedia((m) => [...m, { path, mime: f.type, kind: f.type.startsWith("video") ? "video" : "image", size: f.size, preview: URL.createObjectURL(f) }]);
    }
  }

  async function removeMedia(path: string) {
    setMedia((m) => m.filter((x) => x.path !== path));
    await supabase.storage.from("social").remove([path]);
  }

  function move(i: number, dir: -1 | 1) {
    setMedia((m) => {
      const n = [...m];
      const j = i + dir;
      if (j < 0 || j >= n.length) return m;
      [n[i], n[j]] = [n[j]!, n[i]!];
      return n;
    });
  }

  function payload() {
    return { id: postId, systemId, caption, hashtags, media: media.map(({ preview: _p, ...rest }) => rest), accountIds: selected, plannedAt: plannedIso };
  }

  function save(thenSchedule: boolean) {
    start(async () => {
      const r = await saveDraft(payload());
      if (!r.ok) return void toast.error(r.error);
      if (!thenSchedule) {
        toast.success(scheduledAt ? "Conteúdo salvo no calendário." : "Rascunho salvo.", {
          description: scheduledAt ? longDate.format(new Date(`${scheduledAt.slice(0, 10)}T12:00:00Z`)) : "Defina uma data para ele aparecer no calendário.",
        });
        router.push(scheduledAt ? `/publicacoes?m=${scheduledAt.slice(0, 7)}` : `/publicacoes/${postId}`);
        router.refresh();
        return;
      }
      const at = when === "later" ? plannedIso : null;
      const s = await schedulePost(postId, at);
      if (!s.ok) {
        toast.error(s.error);
        router.push(`/publicacoes/${postId}`);
        return;
      }
      toast.success(when === "now" ? "Publicando agora." : "Publicação agendada.");
      router.push(`/publicacoes/${postId}`);
    });
  }

  const canSchedule = selected.length > 0 && errors.length === 0 && uploading === 0 && (when === "now" || (Boolean(plannedIso) && !inPast));
  const isEmpty = !caption.trim() && hashtags.length === 0 && media.length === 0;

  return (
    <div className="grid items-start gap-4 *:min-w-0 xl:grid-cols-[1.4fr_1fr]">
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader
            title="Mídia"
            description="Até 10 fotos ou vídeos, 50 MB cada. A ordem aqui é a ordem do carrossel."
            action={<ContentDownloads media={media} caption={full} base={base} />}
          />
          <div className="p-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                void upload(e.dataTransfer.files);
              }}
              className={cn("flex flex-col items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center text-sm text-muted transition-colors", drag ? "border-primary bg-primary/5" : "border-line")}
            >
              <ImagePlus className="size-7" aria-hidden />
              <p>Arraste arquivos aqui ou</p>
              <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
                Escolher arquivos
              </Button>
              <input ref={fileRef} type="file" multiple accept={ACCEPT.join(",")} className="hidden" onChange={(e) => e.target.files && void upload(e.target.files)} />
              {uploading > 0 && (
                <p className="flex items-center gap-2 text-primary">
                  <Loader2 className="size-4 animate-spin" /> Enviando {uploading} arquivo(s)…
                </p>
              )}
            </div>
            {media.length > 0 && (
              <ul className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
                {media.map((m, i) => (
                  <li key={m.path} className="group relative aspect-square overflow-hidden rounded-lg bg-surface-2">
                    <MediaThumb m={m} />
                    <span className="absolute top-1 left-1 rounded bg-black/60 px-1.5 text-[10px] font-bold text-white">{i + 1}</span>
                    <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/55 p-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                      <button onClick={() => move(i, -1)} disabled={i === 0} className="grid size-7 place-items-center rounded text-white disabled:opacity-30" aria-label="Mover para a esquerda">
                        <ArrowLeft className="size-4" />
                      </button>
                      <span className="flex">
                        <button
                          onClick={() => downloadOne(m.path, base, i).catch((e: Error) => toast.error(e.message))}
                          className="grid size-7 place-items-center rounded text-white hover:text-primary"
                          aria-label="Baixar arquivo"
                        >
                          <Download className="size-4" />
                        </button>
                        <button onClick={() => void removeMedia(m.path)} className="grid size-7 place-items-center rounded text-white hover:text-danger" aria-label="Remover arquivo">
                          <Trash2 className="size-4" />
                        </button>
                      </span>
                      <button onClick={() => move(i, 1)} disabled={i === media.length - 1} className="grid size-7 place-items-center rounded text-white disabled:opacity-30" aria-label="Mover para a direita">
                        <ArrowRight className="size-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Legenda e hashtags" />
          <div className="flex flex-col gap-3 p-5">
            <Textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={6} maxLength={5000} placeholder="Escreva a legenda…" aria-label="Legenda" />
            <div className="flex flex-wrap gap-1.5">
              {hashtags.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 rounded-md bg-primary/12 px-2 py-0.5 text-xs text-primary">
                  #{t}
                  <button onClick={() => setHashtags((h) => h.filter((x) => x !== t))} aria-label={`Remover #${t}`}>
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
            <Input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "," || e.key === " ") {
                  e.preventDefault();
                  addTags(tagInput);
                }
              }}
              onBlur={() => tagInput && addTags(tagInput)}
              placeholder="Adicionar hashtags (Enter ou espaço)"
              aria-label="Hashtags"
            />
            <p className={cn("text-right text-xs tabular", full.length > tightest ? "text-danger" : "text-muted")}>
              {full.length.toLocaleString("pt-BR")} / {tightest.toLocaleString("pt-BR")} caracteres · {hashtags.length} hashtags
            </p>
          </div>
        </Card>
      </div>

      <div className="flex flex-col gap-4 xl:sticky xl:top-20">
        <Card>
          <CardHeader title="Onde publicar" />
          <ul className="divide-y divide-line">
            {accounts.length === 0 && (
              <li className="flex flex-col items-center gap-1 px-5 py-6 text-center text-sm text-muted">
                <span>Nenhuma rede conectada — tudo bem.</span>
                <span className="text-xs">
                  O conteúdo fica salvo no calendário para baixar quando quiser. Para publicar automático, conecte em{" "}
                  <Link href="/canais" className="font-semibold text-primary underline">
                    Canais
                  </Link>
                  .
                </span>
              </li>
            )}
            {accounts.map((a) => {
              const Icon = ICON[a.provider];
              const on = selected.includes(a.id);
              const issues = on ? validateForNetwork(a.provider, caption, hashtags, media) : [];
              return (
                <li key={a.id}>
                  <label className={cn("flex cursor-pointer items-center gap-3 px-5 py-3", a.status !== "active" && "cursor-not-allowed opacity-60")}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={a.status !== "active"}
                      onChange={() => setSelected((s) => (on ? s.filter((x) => x !== a.id) : [...s, a.id]))}
                      className="size-4 accent-[var(--primary)]"
                    />
                    <Icon className="size-4 text-muted" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{a.name}</span>
                      <span className="block text-xs text-muted">
                        {NETWORK_RULES[a.provider].label}
                        {a.provider === "tiktok" && " · só vídeo"}
                        {a.status !== "active" && " · reconectar em Canais"}
                      </span>
                    </span>
                    {on && (issues.length ? <TriangleAlert className="size-4 text-gold" aria-label="Ajustes necessários" /> : <CheckCircle2 className="size-4 text-primary" aria-label="Pronto" />)}
                  </label>
                </li>
              );
            })}
          </ul>
          {errors.length > 0 && (
            <ul className="space-y-1 border-t border-line bg-gold/5 px-5 py-3 text-xs text-gold">
              {[...new Set(errors)].map((e) => (
                <li key={e}>• {e}</li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Data no calendário" description="Defina o dia e a hora. Sem rede selecionada, o conteúdo fica salvo para baixar e postar depois." />
          <div className="flex flex-col gap-3 p-5 text-sm">
            <label className="flex flex-col gap-1.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                <CalendarDays className="size-3.5" /> Dia e hora
              </span>
              <Input type="datetime-local" aria-label="Data e hora da publicação" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
            </label>
            {slotChoices && <SlotPicker choices={slotChoices} value={scheduledAt} onPick={setScheduledAt} />}
            {scheduledAt && (
              <p className="flex items-center justify-between gap-2 text-xs text-muted">
                <span className="inline-block first-letter:uppercase">{longDate.format(new Date(`${scheduledAt.slice(0, 10)}T12:00:00Z`))}</span>
                <button type="button" className="font-semibold hover:text-fg" onClick={() => setScheduledAt("")}>
                  Limpar data
                </button>
              </p>
            )}

            {selected.length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface-2/50 p-3">
                <label className="flex items-center gap-2">
                  <input type="radio" name="when" checked={when === "later"} onChange={() => setWhen("later")} className="accent-[var(--primary)]" /> Agendar na data acima
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="when" checked={when === "now"} onChange={() => setWhen("now")} className="accent-[var(--primary)]" /> Publicar agora
                </label>
                {when === "later" && !scheduledAt && <p className="text-xs text-gold">Escolha o dia e a hora para agendar.</p>}
                {when === "later" && inPast && <p className="text-xs text-gold">Essa data já passou. Escolha outra para agendar — ou só salve no calendário.</p>}
              </div>
            )}

            {selected.length === 0 && activeAccounts.length > 0 && (
              <p className="flex gap-2 text-xs text-muted">
                <Info className="mt-0.5 size-3.5 shrink-0" /> Marque uma rede em “Onde publicar” para agendar a postagem automática.
              </p>
            )}

            <div className="mt-1 flex flex-wrap justify-end gap-2">
              <Button variant={selected.length ? "secondary" : "primary"} loading={pending} disabled={uploading > 0 || (isEmpty && !scheduledAt)} onClick={() => save(false)}>
                {scheduledAt ? "Salvar no calendário" : "Salvar rascunho"}
              </Button>
              {selected.length > 0 && (
                <Button loading={pending} disabled={!canSchedule} onClick={() => save(true)}>
                  {when === "now" ? "Publicar agora" : "Agendar"}
                </Button>
              )}
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-line px-4 py-2.5 text-xs font-semibold text-muted">Prévia da legenda</div>
          <p className="max-h-60 overflow-y-auto px-4 py-3 text-[13px] whitespace-pre-wrap">
            {full || <span className="text-muted">Sem legenda</span>}
          </p>
        </Card>
      </div>
    </div>
  );
}

const slotDay = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });

/** Horários de postagem do sistema: um clique preenche, e os já ocupados no dia aparecem marcados. */
function SlotPicker({ choices, value, onPick }: { choices: SlotChoices; value: string; onPick: (v: string) => void }) {
  const day = value.slice(0, 10) || choices.next?.slice(0, 10) || choices.today;
  const free = freePostingTimes(
    choices.slots.times,
    choices.taken.filter((t) => t.startsWith(day)).map((t) => t.slice(11, 16)),
  );
  const { next } = choices;
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Horários de postagem" className="flex flex-wrap gap-2">
        {choices.slots.times.map((t) => {
          const on = value === `${day}T${t}`;
          const busy = !free.includes(t);
          return (
            <button
              key={t}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(`${day}T${t}`)}
              title={busy ? "Já tem conteúdo neste horário" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold tabular transition-colors",
                on ? "border-primary bg-primary/12 text-primary" : "border-line hover:bg-surface-2",
                busy && !on && "text-muted",
              )}
            >
              {t} {busy && <span className="text-[11px] font-medium">ocupado</span>}
            </button>
          );
        })}
      </div>
      {next && next !== value && (
        <button type="button" onClick={() => onPick(next)} className="self-start text-xs font-semibold text-primary hover:underline">
          Usar o próximo vazio: {slotDay.format(new Date(`${next.slice(0, 10)}T12:00:00Z`))} às {next.slice(11, 16)}
        </button>
      )}
    </div>
  );
}

function MediaThumb({ m }: { m: LocalMedia }) {
  const supabase = getBrowserClient();
  const [url, setUrl] = useState<string | null>(m.preview ?? null);
  useEffect(() => {
    if (url) return;
    let alive = true;
    supabase.storage
      .from("social")
      .createSignedUrl(m.path, 3600)
      .then(({ data }) => alive && data && setUrl(data.signedUrl));
    return () => {
      alive = false;
    };
  }, [supabase, m.path, url]);
  if (!url) return <div className="size-full animate-pulse" />;
  return m.kind === "video" ? (
    <video src={url} className="size-full object-cover" muted playsInline preload="metadata" />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className="size-full object-cover" />
  );
}
