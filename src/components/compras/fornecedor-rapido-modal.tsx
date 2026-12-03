"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createFornecedor } from "@/server/actions/fornecedores/fornecedores";

// Sem Dialog próprio de propósito — ver nota em produto-rapido-modal.tsx
// (ProdutoRapidoForm) sobre por que isso embute no mesmo diálogo da
// importação em vez de abrir um Dialog aninhado.
export function FornecedorRapidoForm({
  nomeInicial,
  cnpjCpfInicial,
  onCreated,
  onCancelar,
}: {
  nomeInicial: string;
  cnpjCpfInicial: string | null;
  onCreated: (fornecedorId: string, nome: string) => void;
  onCancelar: () => void;
}) {
  const [nome, setNome] = useState(nomeInicial);
  const [cnpjCpf, setCnpjCpf] = useState(cnpjCpfInicial ?? "");
  const [submitting, setSubmitting] = useState(false);

  async function handleCriar() {
    if (nome.trim().length < 2) {
      toast.error("Informe o nome do fornecedor.");
      return;
    }
    setSubmitting(true);
    try {
      const id = await createFornecedor({ nome: nome.trim(), cnpj_cpf: cnpjCpf, telefone: "", email: "" });
      toast.success("Fornecedor criado.");
      onCreated(id, nome.trim());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-foreground">Cadastrar fornecedor</p>
      <div className="space-y-1.5">
        <Label>Nome</Label>
        <Input value={nome} onChange={(e) => setNome(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label>CNPJ/CPF (opcional)</Label>
        <Input value={cnpjCpf} onChange={(e) => setCnpjCpf(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <Button type="button" className="flex-1" disabled={submitting} onClick={handleCriar}>
          {submitting ? "Criando..." : "Criar fornecedor"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancelar}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
