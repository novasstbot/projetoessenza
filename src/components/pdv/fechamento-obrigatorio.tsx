"use client";

import { AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FechamentoForm } from "@/components/caixa/fechamento-dialog";

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

// Tela de bloqueio: aparece no lugar do PDV normal (carrinho/produtos)
// quando o caixa aberto é de um dia anterior — nenhuma venda sai até
// fechar esse caixa e abrir um novo.
export function FechamentoObrigatorio({
  caixaId,
  abertoEm,
  esperado,
  valorAbertura,
  saldoCofreNaAbertura,
}: {
  caixaId: string;
  abertoEm: string;
  esperado: number;
  valorAbertura: number;
  saldoCofreNaAbertura: number | null;
}) {
  return (
    <div className="mx-auto max-w-md">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-destructive" />
            Feche o caixa do dia anterior
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Este caixa foi aberto em {formatDateTime(abertoEm)} e continua aberto. Para registrar
            novas vendas, feche esse caixa e abra um novo caixa pro dia de hoje.
          </p>
          <FechamentoForm
            caixaId={caixaId}
            esperado={esperado}
            valorAbertura={valorAbertura}
            saldoCofreNaAbertura={saldoCofreNaAbertura}
            onSuccess={() => {}}
          />
        </CardContent>
      </Card>
    </div>
  );
}
