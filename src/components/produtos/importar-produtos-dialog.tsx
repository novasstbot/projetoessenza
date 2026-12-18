"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { importarProdutosCsv } from "@/server/actions/produtos/exportacao";
import type { ResultadoImportacaoProdutos } from "@/modules/produtos/types";

export function ImportarProdutosDialog() {
  const [open, setOpen] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoImportacaoProdutos | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setEnviando(true);
    setResultado(null);
    try {
      const formData = new FormData();
      formData.set("file", file);
      const dados = await importarProdutosCsv(formData);
      setResultado(dados);
      if (dados.atualizados > 0) {
        toast.success(`${dados.atualizados} produto(s) atualizado(s).`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ler o arquivo.");
    } finally {
      setEnviando(false);
    }
  }

  function handleOpenChange(novoOpen: boolean) {
    setOpen(novoOpen);
    if (!novoOpen) setResultado(null);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <Upload className="size-4" />
            Importar planilha
          </Button>
        }
      />
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Importar planilha (CSV)</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Use o mesmo arquivo exportado em &quot;Exportar CSV&quot;. O produto é encontrado pela
            coluna <span className="font-medium text-foreground">id_interno</span> — não edite
            essa coluna. As colunas{" "}
            <span className="font-medium text-foreground">
              codigo_interno, produto, variacao, custo, preco_venda (Pix/Dinheiro),
              preco_parcela_1 (1x Crédito) a preco_parcela_10, estoque e estoque_minimo
            </span>{" "}
            são atualizadas com o que estiver na planilha (campo em branco fica como está, não
            apaga o valor já salvo). Categoria, marca e código de barras do arquivo são só
            referência e não são alterados.
          </p>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">estoque</span> não substitui o
            histórico — a diferença pro saldo atual vira uma entrada ou saída normal (igual um
            ajuste manual), então o valor da planilha precisa estar atualizado na hora de
            importar, senão ele some/aparece de novo no próximo ajuste.
          </p>

          <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground hover:bg-muted/50">
            {enviando ? "Processando..." : "Clique para selecionar o arquivo .csv"}
            <input
              type="file"
              accept=".csv"
              className="hidden"
              disabled={enviando}
              onChange={handleFile}
            />
          </label>

          {resultado && (
            <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
              <p className="text-foreground">
                {resultado.atualizados} produto(s) atualizado(s).
              </p>
              {resultado.naoEncontrados.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground">
                    Não encontrado ou id inválido ({resultado.naoEncontrados.length}):
                  </p>
                  <p className="text-xs text-destructive">
                    {resultado.naoEncontrados.join(", ")}
                  </p>
                </div>
              )}
              {resultado.erros.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground">Erros:</p>
                  <ul className="space-y-0.5 text-xs text-destructive">
                    {resultado.erros.map((erro, i) => (
                      <li key={i}>
                        {erro.codigo_interno}: {erro.mensagem}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
