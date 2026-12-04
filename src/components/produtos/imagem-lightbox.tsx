"use client";

import { useState } from "react";
import { cn } from "cn";
import { Dialog, DialogContent } from "@/components/ui/dialog";

export function ImagemLightbox({
  thumbSrc,
  fullSrc,
  alt,
  className,
}: {
  thumbSrc: string;
  fullSrc: string;
  alt: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <img
        src={thumbSrc}
        alt={alt}
        onClick={() => setOpen(true)}
        className={cn("cursor-zoom-in", className)}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-w-[min(92vw,34rem)] items-center justify-center bg-transparent p-0 ring-0 sm:max-w-[min(92vw,34rem)]">
          <img
            src={fullSrc}
            alt={alt}
            className="max-h-[80vh] w-full rounded-xl bg-background object-contain"
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
