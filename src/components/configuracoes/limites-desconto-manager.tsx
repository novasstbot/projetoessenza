"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, EyeOff, Plus, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IntegerInput } from "@/components/ui/integer-input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GerarCodigoLiberacaoCard } from "@/components/configuracoes/gerar-codigo-liberacao-card";
import {
  upsertLimiteGeral,
  toggleLimiteGeralAtivo,
  upsertLimitePorVendedor,
  removerLimitePorVendedor,
  createDataEspecial,
  updateDataEspecial,
  toggleDataEspecialAtiva,
  deleteDataEspecial,
} from "@/server/actions/configuracoes/limites-desconto";
import type {
  LimiteDescontoGeral,
  LimiteDescontoVendedor,
  LimiteDescontoTipo,
  DataEspecialDesconto,
} from "@/modules/descontos/types";
import type { UserRole } from "@/server/auth/session";

type Usuario = { id: string; full_name: string | null; role: UserRole; ativo: boolean; email: string };

function formatLimite(tipo: LimiteDescontoTipo, valor: number) {
  return tipo === "percentual"
    ? `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`
    : valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatData(data: string) {
  return new Date(data + "T00:00:00").toLocaleDateString("pt-BR");
}

function formatPeriodo(dataInicio: string, dataFim: string) {
  return dataInicio === dataFim
    ? formatData(dataInicio)
    : `${formatData(dataInicio)} até ${formatData(dataFim)}`;
}

function LimiteFields({
  tipo,
  valor,
  onTipoChange,
  onValorChange,
}: {
  tipo: LimiteDescontoTipo;
  valor: number;
  onTipoChange: (tipo: LimiteDescontoTipo) => void;
  onValorChange: (valor: number) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex gap-1">
        <Button
          type="button"
          size="xs"
          variant={tipo === "percentual" ? "default" : "outline"}
          onClick={() => onTipoChange("percentual")}
        >
          %
        </Button>
        <Button
          type="button"
          size="xs"
          variant={tipo === "valor_fixo" ? "default" : "outline"}
          onClick={() => onTipoChange("valor_fixo")}
        >
          R$
        </Button>
      </div>
      {tipo === "percentual" ? (
        <IntegerInput min={0} max={100} step={0.1} value={valor} onChange={onValorChange} className="w-28" />
      ) : (
        <CurrencyInput value={valor} onChange={onValorChange} className="w-32" />
      )}
    </div>
  );
}

function CotaDiariaFields({
  ativa,
  tipo,
  valor,
  onAtivaChange,
  onTipoChange,
  onValorChange,
}: {
  ativa: boolean;
  tipo: LimiteDescontoTipo;
  valor: number;
  onAtivaChange: (ativa: boolean) => void;
  onTipoChange: (tipo: LimiteDescontoTipo) => void;
  onValorChange: (valor: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button type="button" size="xs" variant={ativa ? "default" : "outline"} onClick={() => onAtivaChange(true)}>
          Com cota diária
        </Button>
        <Button type="button" size="xs" variant={!ativa ? "default" : "outline"} onClick={() => onAtivaChange(false)}>
          Sem cota diária
        </Button>
      </div>
      {ativa && (
        <LimiteFields tipo={tipo} valor={valor} onTipoChange={onTipoChange} onValorChange={onValorChange} />
      )}
    </div>
  );
}

function LimiteGeralCard({ limiteGeral }: { limiteGeral: LimiteDescontoGeral | null }) {
  const router = useRouter();
  const [limiteTipo, setLimiteTipo] = useState<LimiteDescontoTipo>(limiteGeral?.limite_tipo ?? "percentual");
  const [limiteValor, setLimiteValor] = useState(limiteGeral?.limite_valor ?? 10);
  const [cotaAtiva, setCotaAtiva] = useState(!!limiteGeral?.cota_diaria_tipo);
  const [cotaTipo, setCotaTipo] = useState<LimiteDescontoTipo>(limiteGeral?.cota_diaria_tipo ?? "valor_fixo");
  const [cotaValor, setCotaValor] = useState(limiteGeral?.cota_diaria_valor ?? 0);
  const [submitting, setSubmitting] = useState(false);

  async function handleSalvar() {
    setSubmitting(true);
    try {
      await upsertLimiteGeral({
        limiteTipo,
        limiteValor,
        cotaDiariaTipo: cotaAtiva ? cotaTipo : undefined,
        cotaDiariaValor: cotaAtiva ? cotaValor : undefined,
      });
      toast.success("Limite geral salvo.");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleAtivo() {
    if (!limiteGeral) return;
    try {
      await toggleLimiteGeralAtivo(limiteGeral.id, !limiteGeral.ativo);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar.");
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-base">Limite geral</CardTitle>
          <p className="text-sm text-muted-foreground">
            Teto padrão de desconto por venda, pra quem não tem um limite próprio configurado.
          </p>
        </div>
        {limiteGeral && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={limiteGeral.ativo ? "Desativar" : "Ativar"}
            onClick={handleToggleAtivo}
          >
            {limiteGeral.ativo ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label>Desconto máximo por venda</Label>
          <LimiteFields tipo={limiteTipo} valor={limiteValor} onTipoChange={setLimiteTipo} onValorChange={setLimiteValor} />
        </div>
        <div className="space-y-1.5">
          <Label>Cota diária acumulada (por vendedor, sem override próprio)</Label>
          <CotaDiariaFields
            ativa={cotaAtiva}
            tipo={cotaTipo}
            valor={cotaValor}
            onAtivaChange={setCotaAtiva}
            onTipoChange={setCotaTipo}
            onValorChange={setCotaValor}
          />
        </div>
        <Button type="button" size="sm" disabled={submitting} onClick={handleSalvar}>
          {submitting ? "Salvando..." : "Salvar"}
        </Button>
      </CardContent>
    </Card>
  );
}

function OverrideVendedorForm({
  usuario,
  override,
  onDone,
}: {
  usuario: Usuario;
  override?: LimiteDescontoVendedor;
  onDone: () => void;
}) {
  const router = useRouter();
  const [limiteTipo, setLimiteTipo] = useState<LimiteDescontoTipo>(override?.limite_tipo ?? "percentual");
  const [limiteValor, setLimiteValor] = useState(override?.limite_valor ?? 10);
  const [cotaAtiva, setCotaAtiva] = useState(!!override?.cota_diaria_tipo);
  const [cotaTipo, setCotaTipo] = useState<LimiteDescontoTipo>(override?.cota_diaria_tipo ?? "valor_fixo");
  const [cotaValor, setCotaValor] = useState(override?.cota_diaria_valor ?? 0);
  const [submitting, setSubmitting] = useState(false);

  async function handleSalvar() {
    setSubmitting(true);
    try {
      await upsertLimitePorVendedor(usuario.id, {
        limiteTipo,
        limiteValor,
        cotaDiariaTipo: cotaAtiva ? cotaTipo : undefined,
        cotaDiariaValor: cotaAtiva ? cotaValor : undefined,
      });
      toast.success("Limite salvo.");
      router.refresh();
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <div className="space-y-1.5">
        <Label>Desconto máximo por venda</Label>
        <LimiteFields tipo={limiteTipo} valor={limiteValor} onTipoChange={setLimiteTipo} onValorChange={setLimiteValor} />
      </div>
      <div className="space-y-1.5">
        <Label>Cota diária acumulada</Label>
        <CotaDiariaFields
          ativa={cotaAtiva}
          tipo={cotaTipo}
          valor={cotaValor}
          onAtivaChange={setCotaAtiva}
          onTipoChange={setCotaTipo}
          onValorChange={setCotaValor}
        />
      </div>
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={submitting} onClick={handleSalvar}>
          {submitting ? "Salvando..." : "Salvar"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

function LimitePorVendedorRow({
  usuario,
  override,
}: {
  usuario: Usuario;
  override?: LimiteDescontoVendedor;
}) {
  const router = useRouter();
  const [editando, setEditando] = useState(false);

  async function handleRemover() {
    try {
      await removerLimitePorVendedor(usuario.id);
      toast.success("Limite removido — volta a usar o geral.");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível remover.");
    }
  }

  if (editando) {
    return <OverrideVendedorForm usuario={usuario} override={override} onDone={() => setEditando(false)} />;
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
      <div>
        <p className="font-medium text-foreground">{usuario.full_name ?? usuario.email}</p>
        {override ? (
          <p className="text-xs text-muted-foreground">
            Até {formatLimite(override.limite_tipo, override.limite_valor)} por venda
            {override.cota_diaria_tipo &&
              ` · cota diária ${formatLimite(override.cota_diaria_tipo, override.cota_diaria_valor ?? 0)}`}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">Usa o limite geral</p>
        )}
      </div>
      <div className="flex gap-1">
        <Button type="button" variant="outline" size="sm" onClick={() => setEditando(true)}>
          {override ? "Editar" : "Configurar"}
        </Button>
        {override && (
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Remover" onClick={handleRemover}>
            <Trash2 className="size-4" />
          </Button>
        )}
      </div>
    </div>
  );
}

function LimitePorVendedorCard({
  usuarios,
  limitesVendedor,
}: {
  usuarios: Usuario[];
  limitesVendedor: LimiteDescontoVendedor[];
}) {
  const elegiveis = usuarios.filter((u) => u.role === "vendedor" || u.role === "gerente");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Limite por vendedor</CardTitle>
        <p className="text-sm text-muted-foreground">
          Override pessoal — mais específico que o geral, vale só pra quem for configurado aqui.
        </p>
      </CardHeader>
      <CardContent className="space-y-2">
        {elegiveis.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum vendedor ou gerente cadastrado.</p>
        ) : (
          elegiveis.map((usuario) => (
            <LimitePorVendedorRow
              key={usuario.id}
              usuario={usuario}
              override={limitesVendedor.find((l) => l.user_id === usuario.id)}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}

function DataEspecialForm({
  dataEspecial,
  onDone,
}: {
  dataEspecial?: DataEspecialDesconto;
  onDone: () => void;
}) {
  const router = useRouter();
  const [dataInicio, setDataInicio] = useState(dataEspecial?.data_inicio ?? "");
  const [dataFim, setDataFim] = useState(dataEspecial?.data_fim ?? "");
  const [descricao, setDescricao] = useState(dataEspecial?.descricao ?? "");
  const [limiteTipo, setLimiteTipo] = useState<LimiteDescontoTipo>(dataEspecial?.limite_tipo ?? "percentual");
  const [limiteValor, setLimiteValor] = useState(dataEspecial?.limite_valor ?? 20);
  const [submitting, setSubmitting] = useState(false);

  async function handleSalvar() {
    if (!dataInicio || !dataFim || descricao.trim().length < 2) {
      toast.error("Informe o período (de/até) e uma descrição.");
      return;
    }
    if (dataFim < dataInicio) {
      toast.error("A data final não pode ser antes da inicial.");
      return;
    }
    setSubmitting(true);
    try {
      const values = { dataInicio, dataFim, descricao: descricao.trim(), limiteTipo, limiteValor };
      if (dataEspecial) {
        await updateDataEspecial(dataEspecial.id, values);
      } else {
        await createDataEspecial(values);
      }
      toast.success("Data especial salva.");
      router.refresh();
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label>De</Label>
          <Input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Até</Label>
          <Input type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Descrição</Label>
          <Input
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Ex.: Black Friday"
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>Desconto máximo por venda nesse dia</Label>
        <LimiteFields tipo={limiteTipo} valor={limiteValor} onTipoChange={setLimiteTipo} onValorChange={setLimiteValor} />
      </div>
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={submitting} onClick={handleSalvar}>
          {submitting ? "Salvando..." : "Salvar"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

function DataEspecialRow({ dataEspecial }: { dataEspecial: DataEspecialDesconto }) {
  const router = useRouter();
  const [editando, setEditando] = useState(false);

  async function handleToggleAtiva() {
    try {
      await toggleDataEspecialAtiva(dataEspecial.id, !dataEspecial.ativo);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar.");
    }
  }

  async function handleExcluir() {
    try {
      await deleteDataEspecial(dataEspecial.id);
      toast.success("Data especial removida.");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível remover.");
    }
  }

  if (editando) {
    return <DataEspecialForm dataEspecial={dataEspecial} onDone={() => setEditando(false)} />;
  }

  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-lg border border-border p-3 ${!dataEspecial.ativo ? "opacity-60" : ""}`}
    >
      <div className="flex items-center gap-1.5">
        <div>
          <p className="font-medium text-foreground">
            {formatPeriodo(dataEspecial.data_inicio, dataEspecial.data_fim)} — {dataEspecial.descricao}
          </p>
          <p className="text-xs text-muted-foreground">
            Até {formatLimite(dataEspecial.limite_tipo, dataEspecial.limite_valor)} por venda
          </p>
        </div>
        {!dataEspecial.ativo && <Badge variant="outline">Inativa</Badge>}
      </div>
      <div className="flex gap-1">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Editar" onClick={() => setEditando(true)}>
          <Pencil className="size-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={dataEspecial.ativo ? "Desativar" : "Ativar"}
          onClick={handleToggleAtiva}
        >
          {dataEspecial.ativo ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Remover" onClick={handleExcluir}>
          <Trash2 className="size-4" />
        </Button>
      </div>
    </div>
  );
}

function DatasEspeciaisCard({ datasEspeciais }: { datasEspeciais: DataEspecialDesconto[] }) {
  const [criando, setCriando] = useState(false);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-base">Datas especiais</CardTitle>
          <p className="text-sm text-muted-foreground">
            Nesses dias, o teto configurado aqui vale pra todo mundo (se for maior que o limite normal).
          </p>
        </div>
        {!criando && (
          <Button type="button" size="sm" className="gap-1.5" onClick={() => setCriando(true)}>
            <Plus className="size-4" />
            Nova data
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-2">
        {criando && <DataEspecialForm onDone={() => setCriando(false)} />}
        {datasEspeciais.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma data especial cadastrada.</p>
        ) : (
          datasEspeciais.map((d) => <DataEspecialRow key={d.id} dataEspecial={d} />)
        )}
      </CardContent>
    </Card>
  );
}

export function LimitesDescontoManager({
  limiteGeral,
  limitesVendedor,
  usuarios,
  datasEspeciais,
}: {
  limiteGeral: LimiteDescontoGeral | null;
  limitesVendedor: LimiteDescontoVendedor[];
  usuarios: Usuario[];
  datasEspeciais: DataEspecialDesconto[];
}) {
  return (
    <div className="space-y-4">
      <GerarCodigoLiberacaoCard />
      <LimiteGeralCard limiteGeral={limiteGeral} />
      <LimitePorVendedorCard usuarios={usuarios} limitesVendedor={limitesVendedor} />
      <DatasEspeciaisCard datasEspeciais={datasEspeciais} />
    </div>
  );
}
