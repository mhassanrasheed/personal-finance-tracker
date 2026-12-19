"use client";

import { FileText, Upload } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { importFileProblem } from "@/domain/importing";

const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/**
 * A place to drop one CSV file, or to click or press Space on to pick one. Underneath is the browser's own
 * file input, so it works from the keyboard and with a screen reader.
 */
export function FileDrop({ file, onChange, disabled }: { file: File | null; onChange: (file: File | null) => void; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();

  function choose(files: FileList | null) {
    const picked = files?.[0] ?? null;
    const wrong = !picked ? null : files!.length > 1 ? "Import one file at a time." : importFileProblem(picked);
    setProblem(wrong);
    onChange(wrong ? null : picked);
    // So picking the same file again still counts as a change.
    if (input.current) input.current.value = "";
  }

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!disabled) choose(e.dataTransfer.files);
        }}
        className={`relative rounded-xl border border-dashed transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-accent ${over ? "border-accent bg-raised" : "border-line-strong"}`}
      >
        <input
          ref={input}
          id={id}
          type="file"
          accept=".csv,text/csv"
          disabled={disabled}
          aria-describedby={`${id}-about`}
          aria-invalid={problem ? true : undefined}
          onChange={(e) => choose(e.target.files)}
          className="sr-only"
        />
        <label htmlFor={id} className={`flex min-h-40 flex-col items-center justify-center gap-1 px-4 py-8 text-center text-sm ${disabled ? "" : "cursor-pointer"}`}>
          {file ? <FileText className="mb-2 size-5 text-accent" aria-hidden /> : <Upload className="mb-2 size-5 text-secondary" aria-hidden />}
          <span className="max-w-full font-medium wrap-anywhere">{over ? "Drop it here" : file ? file.name : "Drop a CSV file here"}</span>
          <span id={`${id}-about`} className="text-muted">
            {file ? (
              `${fileSize(file.size)} · click to choose another`
            ) : (
              <>
                or <span className="text-accent underline">choose one</span> from this device, up to 5 MB
              </>
            )}
          </span>
        </label>
      </div>
      <div aria-live="polite" className="mt-2 text-sm empty:hidden">
        {problem && <span className="text-negative">{problem}</span>}
      </div>
      {file && !disabled && (
        <Button variant="quiet" size="sm" className="mt-2" onClick={() => choose(null)}>
          Remove file
        </Button>
      )}
    </div>
  );
}
