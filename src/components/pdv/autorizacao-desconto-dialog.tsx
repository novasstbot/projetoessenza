"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ShieldAlert } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listarAutorizadores,
  autorizarDescontoExtra,
  autorizarDescontoPorCodigo,
} from "@/server/actions/pdv/autorizacao-desconto";

type Autorizador = { id: string; full_name: string | null; email: string };

export function AutorizacaoDescontoDialog({
  open,
  onOpenChange,
  onAutorizado,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAutorizado: (autorizacaoId: string) => void;
}) {
  const [modo, setModo] = useState<"senha" | "codigo">("senha");
  const [autorizadores, setAutorizadores] = useState<Autorizador[]>([]);
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [codigo, setCodigo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    listarAutorizadores()
      .then((data) => {
        setAutorizadores(data);
        setUserId((prev) => prev || data[0]?.id || "");
      })
      .catch(() => toast.error("Não foi possível carregar quem pode autorizar."));
  }, [open]);

  async function handleAutorizarSenha() {
    if (!userId) {
      toast.error("Selecione quem vai autorizar.");
      return;
    }
    if (!password) {
      toast.error("Informe a senha.");
      return;
    }
    setSubmitting(true);
    try {
      const autorizacaoId = await autorizarDescontoExtra({ userId, password });
      toast.success("Desconto autorizado.");
      setPassword("");
      onAutorizado(autorizacaoId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível autorizar.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAutorizarCodigo() {
    if (codigo.trim().length !== 4) {
      toast.error("Informe o código de liberação de 4 dígitos.");
      return;
    }
    setSubmitting(true);
    try {
      const autorizacaoId = await autorizarDescontoPorCodigo(codigo.trim());
      toast.success("Desconto autorizado.");
      setCodigo("");
      onAutorizado(autorizacaoId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível autorizar.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) {
          setPassword("");
          setCodigo("");
        }
        onOpenChange(value);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-destructive" />
            Desconto acima do limite
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Esse desconto passa do limite permitido. Peça pra um admin ou gerente autorizar.
          </p>
          <div className="flex gap-1.5">
            <Button
              type="button"
              size="xs"
              variant={modo === "senha" ? "default" : "outline"}
              onClick={() => setModo("senha")}
            >
              Senha
            </Button>
            <Button
              type="button"
              size="xs"
              variant={modo === "codigo" ? "default" : "outline"}
              onClick={() => setModo("codigo")}
            >
              Código
            </Button>
          </div>
          {modo === "senha" ? (
            <>
              <div className="space-y-1.5">
                <Label>Quem vai autorizar</Label>
                <Select value={userId} onValueChange={(v) => v && setUserId(v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {() =>
                        autorizadores.find((a) => a.id === userId)?.full_name ??
                        (autorizadores.length === 0 ? "Nenhum admin/gerente disponível" : "Selecione")
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {autorizadores.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.full_name ?? a.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Senha</Label>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAutorizarSenha())}
                />
              </div>
              <Button type="button" className="w-full" disabled={submitting} onClick={handleAutorizarSenha}>
                {submitting ? "Autorizando..." : "Autorizar"}
              </Button>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label>Código de liberação</Label>
                <Input
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="4 dígitos"
                  inputMode="numeric"
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAutorizarCodigo())}
                />
              </div>
              <Button type="button" className="w-full" disabled={submitting} onClick={handleAutorizarCodigo}>
                {submitting ? "Autorizando..." : "Autorizar"}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
