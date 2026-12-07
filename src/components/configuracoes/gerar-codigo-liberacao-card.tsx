"use client";

import { useState } from "react";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { gerarCodigoDesconto } from "@/server/actions/pdv/autorizacao-desconto";
import { gerarCodigoCancelamento } from "@/server/actions/pdv/vendas";

type Tipo = "desconto" | "cancelamento";

export function GerarCodigoLiberacaoCard() {
  const [tipo, setTipo] = useState<Tipo>("desconto");
  const [codigo, setCodigo] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);

  function trocarTipo(novoTipo: Tipo) {
    setTipo(novoTipo);
    setCodigo(null);
  }

  async function handleGerar() {
    setGerando(true);
    try {
      const novoCodigo =
        tipo === "desconto" ? await gerarCodigoDesconto() : await gerarCodigoCancelamento();
      setCodigo(novoCodigo);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o código.");
    } finally {
      setGerando(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Códigos de liberação à distância</CardTitle>
        <p className="text-sm text-muted-foreground">
          Gere um código de 4 dígitos de uso único e passe por telefone pro operador de caixa
          digitar no PDV — libera desconto acima do limite ou cancelamento de venda sem precisar
          estar presente no terminal. Vale por {tipo === "desconto" ? "5" : "10"} minutos.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={tipo === "desconto" ? "default" : "outline"}
            onClick={() => trocarTipo("desconto")}
          >
            Desconto
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tipo === "cancelamento" ? "default" : "outline"}
            onClick={() => trocarTipo("cancelamento")}
          >
            Cancelamento
          </Button>
        </div>
        {codigo ? (
          <div className="space-y-2 text-center">
            <p className="font-heading text-4xl font-semibold tracking-[0.3em] text-foreground">
              {codigo}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={handleGerar} disabled={gerando}>
              Gerar outro
            </Button>
          </div>
        ) : (
          <Button type="button" className="gap-1.5" disabled={gerando} onClick={handleGerar}>
            <KeyRound className="size-3.5" />
            {gerando ? "Gerando..." : "Gerar código"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
