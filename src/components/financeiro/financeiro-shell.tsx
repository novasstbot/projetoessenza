"use client";

import { useState } from "react";
import { ArrowUpCircle, ArrowDownCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ContasPagarSection } from "@/components/financeiro/contas-pagar-section";
import { ContasReceberSection } from "@/components/financeiro/contas-receber-section";
import { ContasFinanceirasSaldos } from "@/components/financeiro/contas-financeiras-saldos";
import { RecebiveisSection } from "@/components/financeiro/recebiveis-section";
import { LancamentosCompletoSection } from "@/components/financeiro/lancamentos-completo-section";
import type {
  ContaFinanceira,
  ContaPagar,
  ContaReceber,
  RecebivelCartao,
  LancamentoFinanceiro,
} from "@/modules/financeiro/types";
import type { Fornecedor } from "@/modules/fornecedores/types";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

type Categoria = "resumido" | "completo";
type ClienteOpcao = { id: string; full_name: string };

export function FinanceiroShell({
  contasFinanceiras,
  saldos,
  totalPendentePagar,
  totalPendenteReceber,
  contasPagar,
  contasReceber,
  fornecedores,
  clientes,
  recebiveis,
  lancamentosIniciais,
  canManage,
}: {
  contasFinanceiras: ContaFinanceira[];
  saldos: Map<string, number>;
  totalPendentePagar: number;
  totalPendenteReceber: number;
  contasPagar: ContaPagar[];
  contasReceber: ContaReceber[];
  fornecedores: Fornecedor[];
  clientes: ClienteOpcao[];
  recebiveis: RecebivelCartao[];
  lancamentosIniciais: LancamentoFinanceiro[];
  canManage: boolean;
}) {
  const [categoria, setCategoria] = useState<Categoria>("resumido");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          variant={categoria === "resumido" ? "secondary" : "outline"}
          size="sm"
          onClick={() => setCategoria("resumido")}
        >
          Resumido
        </Button>
        <Button
          type="button"
          variant={categoria === "completo" ? "secondary" : "outline"}
          size="sm"
          onClick={() => setCategoria("completo")}
        >
          Completo
        </Button>
      </div>

      <hr className="border-border" />

      {categoria === "resumido" ? (
        <div className="space-y-6">
          <ContasFinanceirasSaldos contas={contasFinanceiras} saldos={saldos} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Card>
              <CardContent className="flex items-center gap-3 py-4">
                <ArrowUpCircle className="size-5 shrink-0 text-destructive" />
                <div>
                  <p className="text-xs text-muted-foreground">Total a pagar (pendente)</p>
                  <p className="text-xl font-semibold text-foreground">
                    {formatCurrency(totalPendentePagar)}
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center gap-3 py-4">
                <ArrowDownCircle className="size-5 shrink-0 text-gold" />
                <div>
                  <p className="text-xs text-muted-foreground">Total a receber (pendente)</p>
                  <p className="text-xl font-semibold text-foreground">
                    {formatCurrency(totalPendenteReceber)}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          <ContasPagarSection
            contas={contasPagar}
            contasFinanceiras={contasFinanceiras}
            fornecedores={fornecedores}
            canManage={canManage}
          />

          <ContasReceberSection
            contas={contasReceber}
            contasFinanceiras={contasFinanceiras}
            clientes={clientes}
            canManage={canManage}
          />

          <RecebiveisSection recebiveis={recebiveis} contasFinanceiras={contasFinanceiras} />
        </div>
      ) : (
        <LancamentosCompletoSection
          lancamentosIniciais={lancamentosIniciais}
          fornecedores={fornecedores}
          clientes={clientes}
          contasFinanceiras={contasFinanceiras}
        />
      )}
    </div>
  );
}
