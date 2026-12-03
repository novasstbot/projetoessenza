"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createFornecedor } from "@/server/actions/fornecedores/fornecedores";

export function FornecedorRapidoModal({
  open,
  onOpenChange,
  nomeInicial,
  cnpjCpfInicial,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nomeInicial: string;
  cnpjCpfInicial: string | null;
  onCreated: (fornecedorId: string, nome: string) => void;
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
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (value) {
          setNome(nomeInicial);
          setCnpjCpf(cnpjCpfInicial ?? "");
        }
        onOpenChange(value);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Cadastrar fornecedor</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Nome</Label>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>CNPJ/CPF (opcional)</Label>
            <Input value={cnpjCpf} onChange={(e) => setCnpjCpf(e.target.value)} />
          </div>
          <Button type="button" className="w-full" disabled={submitting} onClick={handleCriar}>
            {submitting ? "Criando..." : "Criar fornecedor"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
